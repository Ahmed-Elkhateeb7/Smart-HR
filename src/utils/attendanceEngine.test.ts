import assert from 'node:assert/strict';
import {
  buildAttendanceAuditDigest,
  runLocalAttendanceAudit,
  calculateRotatedShiftNumber,
  deduplicatePunches,
  evaluateAllAttendanceRecords,
  evaluateAttendanceRecord,
  getSaturdayWeekStartYMD,
  pairEmployeePunches,
  parseYMDLocal,
  RawPunchEvent,
} from './attendanceEngine';
import { initialCompanySettings, initialShifts } from '../data/initialData';
import { CompanySettings, Employee } from '../types';

function makePunch(dateStr: string, timeStr: string, punchType?: 'in' | 'out'): RawPunchEvent {
  const parsed = parseYMDLocal(dateStr);
  assert(parsed, `Invalid test date: ${dateStr}`);
  const [h, m] = timeStr.split(':').map(Number);
  return {
    dtMs: parsed.utcMs + (h * 60 + m) * 60000,
    dateStr,
    timeStr,
    punchType,
  };
}

function makeEmp(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-101',
    employeeCode: '101',
    name: 'أحمد محمد',
    position: 'فني تشغيل',
    department: 'التشغيل والخدمات',
    email: '',
    phone: '',
    avatar: '',
    baseSalary: 6000,
    housingAllowance: 0,
    transportAllowance: 0,
    otherAllowances: 0,
    gosiInsurance: 0,
    iqamaOrIdNumber: '29001010101010',
    iqamaExpiryDate: '',
    contractType: 'مصري',
    contractExpiryDate: '',
    joinDate: '2025-01-01',
    status: 'active',
    bankAccount: '',
    bankName: '',
    ...overrides,
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// 1. Shift 3 Cross-Midnight: Thu 22:44 -> Fri 08:02
test('1. Shift 3 cross-midnight links Friday 08:02 to Thursday 22:44 without Friday orphan', () => {
  const emp = makeEmp({ anchorShiftNumber: 3, anchorWeekDate: '2026-01-03' }); // Sat 2026-01-03 -> Shift 3
  const punches = [
    makePunch('2026-01-08', '22:44'), // Thursday
    makePunch('2026-01-09', '08:02'), // Friday morning checkout
  ];

  const records = pairEmployeePunches(punches, emp, initialShifts, initialCompanySettings);
  assert.equal(records.length, 1, 'Expected exactly 1 merged Thursday Shift 3 record');
  const rec = records[0];
  assert.equal(rec.date, '2026-01-08');
  assert.equal(rec.checkIn, '22:44');
  assert.equal(rec.checkOut, '08:02');
  assert.equal(rec.shiftNumber, 3);
  assert.equal(rec.crossMidnight, true);
  assert.equal(rec.delayMinutes, 0);
  assert.equal(rec.earlyLeaveMinutes, 0);
  assert.equal(rec.status, 'present');
  assert.equal(rec.actualWorkedHours, 9.3); // 9h 18m = 558m = 9.3h
});

// 2. Friday Shift 2 + Saturday Distinction & Orphan Saturday 08:02 Checkout
test('2. Friday Shift 2 (19:55 Fri -> 08:02 Sat) + Sat 22:45 Shift 3 + standalone Sat 08:02 orphan', () => {
  // Week of 2026-01-03 (Sat-Fri) = Shift 1 -> Eligible Friday Shift 2 (20:00 -> 08:00)
  // Next Week starting Sat 2026-01-10 rotates: Shift 1 -> Shift 3 (23:00 -> 08:00)
  const emp = makeEmp({ anchorShiftNumber: 1, anchorWeekDate: '2026-01-03' });

  const punches = [
    makePunch('2026-01-09', '19:55'), // Friday Shift 2 check-in
    makePunch('2026-01-10', '08:02'), // Saturday morning checkout of Friday Shift 2
    makePunch('2026-01-10', '22:45'), // Saturday night check-in of Shift 3 (Week 2)
  ];

  const records = pairEmployeePunches(punches, emp, initialShifts, initialCompanySettings);
  assert.equal(records.length, 2, 'Expected Friday Shift 2 record and Saturday Shift 3 record');

  const fri = records[0];
  assert.equal(fri.date, '2026-01-09');
  assert.equal(fri.shiftNumber, 'friday_2');
  assert.equal(fri.isAuthorizedFriday, true);
  assert.equal(fri.checkIn, '19:55');
  assert.equal(fri.checkOut, '08:02');
  assert.equal(fri.fridayOvertimeHours, 12); // 727m rounded to nearest 15m = 720m = 12h
  assert.equal(fri.regularOvertimeHours, 0);

  const sat = records[1];
  assert.equal(sat.date, '2026-01-10');
  assert.equal(sat.shiftNumber, 3);
  assert.equal(sat.checkIn, '22:45');
  assert.equal(sat.checkOut, '-');
  assert.equal(sat.status, 'incomplete');
  assert.equal(sat.needsReview, true);

  // Split 8h + 4h mode check for Friday Shift 2
  const friSplit = evaluateAttendanceRecord(fri, emp, initialShifts, {
    ...initialCompanySettings,
    fridayOvertimeMode: 'split_8h_plus_4h',
  });
  assert.equal(friSplit.fridayOvertimeHours, 4);

  // Standalone Sat 08:02 when Fri night check-in was missed
  const orphanRecords = pairEmployeePunches(
    [makePunch('2026-01-10', '08:02')],
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(orphanRecords.length, 1);
  assert.equal(orphanRecords[0].date, '2026-01-09', 'Should attribute orphan Sat 08:02 to Friday');
  assert.equal(orphanRecords[0].checkIn, '-');
  assert.equal(orphanRecords[0].checkOut, '08:02');
  assert.equal(orphanRecords[0].status, 'incomplete');
});

// 3. Duplicate Punches Filtering (< duplicatePunchWindowMinutes)
test('3. Duplicate punches within <5m are deduplicated and flagged for review', () => {
  const emp = makeEmp({ anchorShiftNumber: 1, anchorWeekDate: '2026-01-03' });
  const punches = [
    makePunch('2026-01-04', '08:02'),
    makePunch('2026-01-04', '08:04'), // +2 mins duplicate
    makePunch('2026-01-04', '16:10'),
  ];

  const dedup = deduplicatePunches(punches, 5);
  assert.equal(dedup.punches.length, 2);
  assert.equal(dedup.totalRemoved, 1);

  const records = pairEmployeePunches(punches, emp, initialShifts, initialCompanySettings);
  assert.equal(records.length, 1);
  assert.equal(records[0].checkIn, '08:02');
  assert.equal(records[0].checkOut, '16:10');
  assert.equal(records[0].duplicatePunchesRemoved, 1);
  assert.equal(records[0].needsReview, true);
});

// 4. Missing Check-out / Missing Check-in ("غير مسجل (تعبئة)" without fake defaults)
test('4. Missing checkout becomes incomplete ("غير مسجل (تعبئة)") with zero deduction or overtime', () => {
  const emp = makeEmp({ anchorShiftNumber: 3, anchorWeekDate: '2026-01-03' });
  const records = pairEmployeePunches(
    [makePunch('2026-01-04', '22:44')],
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(records.length, 1);
  const rec = records[0];
  assert.equal(rec.status, 'incomplete');
  assert.equal(rec.checkIn, '22:44');
  assert.equal(rec.checkOut, '-');
  assert.equal(rec.delayMinutes, 0);
  assert.equal(rec.halfDayDeduction, false);
  assert.equal(rec.regularOvertimeHours, 0);
  assert.equal(rec.needsReview, true);
});

// 5. Check-in Grace (30 mins) & Configurable Delay Mode
test('5. Check-in grace (08:30 = 0m delay; 08:31 = 31m from_shift_start or 1m after_grace)', () => {
  const emp = makeEmp({ anchorShiftNumber: 1, anchorWeekDate: '2026-01-03' });

  const onTime = evaluateAttendanceRecord(
    {
      id: 't5a',
      employeeId: emp.id,
      employeeName: emp.name,
      department: emp.department,
      date: '2026-01-04',
      checkIn: '08:30',
      checkOut: '16:00',
      delayMinutes: 0,
      earlyLeaveMinutes: 0,
      status: 'present',
      shiftName: '',
    },
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(onTime.delayMinutes, 0);
  assert.equal(onTime.status, 'present');

  const lateFromStart = evaluateAttendanceRecord(
    { ...onTime, id: 't5b', checkIn: '08:31' },
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(lateFromStart.delayMinutes, 31);
  assert.equal(lateFromStart.status, 'late');

  const lateAfterGrace = evaluateAttendanceRecord(
    { ...onTime, id: 't5c', checkIn: '08:31' },
    emp,
    initialShifts,
    { ...initialCompanySettings, delayCalculationMode: 'after_grace' }
  );
  assert.equal(lateAfterGrace.delayMinutes, 1);
  assert.equal(lateAfterGrace.status, 'late');
});

// 6. Early Leave Grace (5 mins)
test('6. Early leave grace (15:56 = 0m early; 15:54 = 6m early)', () => {
  const emp = makeEmp({ anchorShiftNumber: 1, anchorWeekDate: '2026-01-03' });

  const withinGrace = evaluateAttendanceRecord(
    {
      id: 't6a',
      employeeId: emp.id,
      employeeName: emp.name,
      department: emp.department,
      date: '2026-01-04',
      checkIn: '08:00',
      checkOut: '15:56',
      delayMinutes: 0,
      earlyLeaveMinutes: 0,
      status: 'present',
      shiftName: '',
    },
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(withinGrace.earlyLeaveMinutes, 0);
  assert.equal(withinGrace.status, 'present');

  const early = evaluateAttendanceRecord(
    { ...withinGrace, id: 't6b', checkOut: '15:54' },
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(early.earlyLeaveMinutes, 6);
  assert.equal(early.status, 'early_leave');
});

// 7. Half-Day Deduction + Regular Overtime (min 30m, rounding, full-shift check, large OT approval)
test('7. Half-day deduction, OT threshold/rounding/full-shift, and large OT >4h hold & approval', () => {
  const emp = makeEmp({ anchorShiftNumber: 1, anchorWeekDate: '2026-01-03' });

  // 7a. Worked 3.5h (<4h half of 8h shift) -> Half-day deduction
  const halfDay = evaluateAttendanceRecord(
    {
      id: 't7a',
      employeeId: emp.id,
      employeeName: emp.name,
      department: emp.department,
      date: '2026-01-04',
      checkIn: '08:00',
      checkOut: '11:30',
      delayMinutes: 0,
      earlyLeaveMinutes: 0,
      status: 'present',
      shiftName: '',
    },
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(halfDay.halfDayDeduction, true);
  assert(halfDay.halfDayReason && halfDay.halfDayReason.length > 0);
  assert.equal(halfDay.regularOvertimeHours, 0);

  // 7b. Worked 7h55m (08:40 -> 16:35): checkout is +35m after shift end, but didn't finish 8h basic shift
  const incompleteBasicForOT = evaluateAttendanceRecord(
    { ...halfDay, id: 't7b', checkIn: '08:40', checkOut: '16:35' },
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(incompleteBasicForOT.regularOvertimeHours, 0);

  // 7c. 08:00 -> 16:40 (40m OT): 15m rounding -> 0.75h, 30m rounding -> 0.5h
  const ot15 = evaluateAttendanceRecord(
    { ...halfDay, id: 't7c1', checkIn: '08:00', checkOut: '16:40' },
    emp,
    initialShifts,
    { ...initialCompanySettings, overtimeRoundingMinutes: 15 }
  );
  assert.equal(ot15.regularOvertimeHours, 0.75);

  const ot30 = evaluateAttendanceRecord(
    { ...halfDay, id: 't7c2', checkIn: '08:00', checkOut: '16:40' },
    emp,
    initialShifts,
    { ...initialCompanySettings, overtimeRoundingMinutes: 30 }
  );
  assert.equal(ot30.regularOvertimeHours, 0.5);

  // 7d. 08:02 -> 22:53 (large OT ~7h > 4h limit): held until HR approves
  const largeOtPending = evaluateAttendanceRecord(
    { ...halfDay, id: 't7d', checkIn: '08:02', checkOut: '22:53' },
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(largeOtPending.pendingLargeOvertimeHours, 7);
  assert.equal(largeOtPending.regularOvertimeHours, 0);
  assert.equal(largeOtPending.needsReview, true);

  const largeOtApproved = evaluateAttendanceRecord(
    { ...largeOtPending, approvedLargeOvertime: true },
    emp,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(largeOtApproved.regularOvertimeHours, 7);
  // 16:00 -> 20:00 (4h day), 20:00 -> 23:00 (3h night)
  assert.equal(largeOtApproved.dayOvertimeHours, 4);
  assert.equal(largeOtApproved.nightOvertimeHours, 3);
});

// 8. Weekly Cyclic Rotation Across Year Boundary + Friday Eligibility + Inferred Shift
test('8. Weekly rotation 3 -> 2 -> 1 -> 3 across Dec->Jan, Friday rules, and inferred shift fallback', () => {
  // Sat 2025-12-20 = Shift 3
  assert.equal(getSaturdayWeekStartYMD('2025-12-25'), '2025-12-20');
  assert.equal(calculateRotatedShiftNumber(3, '2025-12-20', '2025-12-25'), 3); // Week 0
  assert.equal(calculateRotatedShiftNumber(3, '2025-12-20', '2025-12-27'), 2); // Week 1 Sat (Dec)
  assert.equal(calculateRotatedShiftNumber(3, '2025-12-20', '2026-01-01'), 2); // Week 1 Thu (Jan new year!)
  assert.equal(calculateRotatedShiftNumber(3, '2025-12-20', '2026-01-03'), 1); // Week 2 Sat
  assert.equal(calculateRotatedShiftNumber(3, '2025-12-20', '2026-01-10'), 3); // Week 3 Sat

  // Friday Eligibility: Shift 2 week -> Friday Shift 1 (08:00 -> 20:00)
  const empWeekShift2 = makeEmp({ anchorShiftNumber: 2, anchorWeekDate: '2026-01-03' });
  const friShift1Rec = evaluateAttendanceRecord(
    {
      id: 't8a',
      employeeId: empWeekShift2.id,
      employeeName: empWeekShift2.name,
      department: empWeekShift2.department,
      date: '2026-01-09', // Friday
      checkIn: '08:00',
      checkOut: '20:00',
      delayMinutes: 0,
      earlyLeaveMinutes: 0,
      status: 'present',
      shiftName: '',
    },
    empWeekShift2,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(friShift1Rec.shiftNumber, 'friday_1');
  assert.equal(friShift1Rec.isAuthorizedFriday, true);
  assert.equal(friShift1Rec.fridayOvertimeHours, 12);
  assert.equal(friShift1Rec.needsReview, false);

  // Shift 3 week on Friday -> flags for HR review under default 'review' rule
  const empWeekShift3 = makeEmp({ anchorShiftNumber: 3, anchorWeekDate: '2026-01-03' });
  const friShift3Rec = evaluateAttendanceRecord(
    { ...friShift1Rec, id: 't8b' },
    empWeekShift3,
    initialShifts,
    initialCompanySettings
  );
  assert.equal(friShift3Rec.needsReview, true);

  // Unknown anchor shift -> inferred shift from punches + flagged
  const empNoAnchor = makeEmp({ anchorShiftNumber: undefined, anchorWeekDate: undefined });
  const inferredBatch = evaluateAllAttendanceRecords(
    [
      {
        id: 't8c',
        employeeId: empNoAnchor.id,
        employeeName: empNoAnchor.name,
        department: empNoAnchor.department,
        date: '2026-01-04',
        checkIn: '16:05',
        checkOut: '23:00',
        delayMinutes: 0,
        earlyLeaveMinutes: 0,
        status: 'present',
        shiftName: '',
      },
    ],
    [empNoAnchor],
    initialShifts,
    initialCompanySettings as CompanySettings
  );
  assert.equal(inferredBatch[0].shiftNumber, 2);
  assert.equal(inferredBatch[0].isInferredShift, true);
  assert.equal(inferredBatch[0].needsReview, true);
});

// 9. Employee 191 (LABELED in/out, exact same timestamp 08:00, reversed order)
test('9. Emp 191 labeled back-to-back Fri Shift 2 (20:00->08:00 Sat) + Sat Shift 1 (08:00->16:00) even with 60m dedupe', () => {
  const emp = makeEmp({ id: 'emp-191', employeeCode: '191', name: 'موظف 191', anchorShiftNumber: 1, anchorWeekDate: '2026-10-31' });
  // Intentionally place 'in' before 'out' at 2026-11-07 08:00 and use a 60m dedupe window!
  const punches = [
    makePunch('2026-11-06', '20:00', 'in'),
    makePunch('2026-11-07', '08:00', 'in'),
    makePunch('2026-11-07', '08:00', 'out'),
    makePunch('2026-11-07', '16:00', 'out'),
  ];

  const dedup = deduplicatePunches(punches, 60);
  assert.equal(dedup.punches.length, 4, 'Opposite punch types (out vs in) must NEVER be deduplicated');
  assert.equal(dedup.punches[1].punchType, 'out', 'Same-timestamp out must sort before in');
  assert.equal(dedup.punches[2].punchType, 'in', 'Same-timestamp in must follow out');

  const records = pairEmployeePunches(punches, emp, initialShifts, {
    ...initialCompanySettings,
    duplicatePunchWindowMinutes: 60,
  });
  assert.equal(records.length, 2, 'Expected 2 clean records: Friday Shift 2 + Saturday Shift 1');

  const fri = records[0];
  assert.equal(fri.date, '2026-11-06');
  assert.equal(fri.checkIn, '20:00');
  assert.equal(fri.checkOut, '08:00');
  assert.equal(fri.checkOutDate, '2026-11-07');
  assert.equal(fri.shiftNumber, 'friday_2');
  assert.equal(fri.crossMidnight, true);
  assert.equal(fri.isDoubleShift, true);
  assert.equal(fri.actualWorkedHours, 12);
  assert.equal(fri.fridayOvertimeHours, 12);
  assert.equal(fri.status, 'present');

  const sat = records[1];
  assert.equal(sat.date, '2026-11-07');
  assert.equal(sat.checkIn, '08:00');
  assert.equal(sat.checkOut, '16:00');
  assert.equal(sat.checkOutDate, '2026-11-07');
  assert.equal(sat.shiftNumber, 1);
  assert.equal(sat.isDoubleShift, true);
  assert.equal(sat.actualWorkedHours, 8);
  assert.equal(sat.delayMinutes, 0);
  assert.equal(sat.earlyLeaveMinutes, 0);
  assert.equal(sat.status, 'present');
});

// 10. Employee 191 (LABELED in/out with 2-minute gap: 08:00 out -> 08:02 in)
test('10. Emp 191 back-to-back with 08:00 out and 08:02 in keeps both punches under 5m or 60m dedupe', () => {
  const emp = makeEmp({ id: 'emp-191', employeeCode: '191', name: 'موظف 191' });
  const punches = [
    makePunch('2026-11-06', '20:00', 'in'),
    makePunch('2026-11-07', '08:00', 'out'),
    makePunch('2026-11-07', '08:02', 'in'),
    makePunch('2026-11-07', '16:00', 'out'),
  ];
  const records = pairEmployeePunches(punches, emp, initialShifts, {
    ...initialCompanySettings,
    duplicatePunchWindowMinutes: 60,
  });
  assert.equal(records.length, 2);
  assert.equal(records[0].date, '2026-11-06');
  assert.equal(records[0].checkIn, '20:00');
  assert.equal(records[0].checkOut, '08:00');
  assert.equal(records[0].checkOutDate, '2026-11-07');
  assert.equal(records[1].date, '2026-11-07');
  assert.equal(records[1].checkIn, '08:02');
  assert.equal(records[1].checkOut, '16:00');
  assert.equal(records[1].delayMinutes, 0);
});

// 11. Employee 191 (UNLABELED single turnaround punch: 20:00 -> 08:00 -> 16:00)
test('11. Emp 191 unlabeled single 08:00 turnaround punch splits into Fri 20:00->08:00 + Sat 08:00->16:00', () => {
  const emp = makeEmp({ id: 'emp-191', employeeCode: '191', name: 'موظف 191' });
  const punches = [
    makePunch('2026-11-06', '20:00'),
    makePunch('2026-11-07', '08:00'),
    makePunch('2026-11-07', '16:00'),
  ];
  const records = pairEmployeePunches(punches, emp, initialShifts, initialCompanySettings);
  assert.equal(records.length, 2, 'Single turnaround 08:00 punch must close Fri and open Sat');
  assert.equal(records[0].date, '2026-11-06');
  assert.equal(records[0].checkIn, '20:00');
  assert.equal(records[0].checkOut, '08:00');
  assert.equal(records[0].checkOutDate, '2026-11-07');
  assert.equal(records[0].fridayOvertimeHours, 12);
  assert.equal(records[1].date, '2026-11-07');
  assert.equal(records[1].checkIn, '08:00');
  assert.equal(records[1].checkOut, '16:00');
  assert.equal(records[1].actualWorkedHours, 8);
  assert.equal(records[1].isDoubleShift, true);
  assert.equal(records[1].needsReview, true, 'Dual-use punch must be flagged for HR confirmation');
});

// 12. Audit digest flags back-to-back shifts & preserves raw punch evidence
test('12. buildAttendanceAuditDigest prioritizes back-to-back shifts with raw punches', () => {
  const emp = makeEmp({ id: 'emp-191', employeeCode: '191', name: 'موظف 191' });
  const punches = [
    makePunch('2026-11-06', '20:00', 'in'),
    makePunch('2026-11-07', '08:00', 'out'),
    makePunch('2026-11-07', '08:00', 'in'),
    makePunch('2026-11-07', '16:00', 'out'),
  ];
  const records = pairEmployeePunches(punches, emp, initialShifts, initialCompanySettings);
  const digest = buildAttendanceAuditDigest(records, [emp], { '191': punches });
  assert.equal(digest.doubleShiftCount, 2);
  assert.equal(digest.flaggedEmployeesCount, 1);
  assert.equal(digest.cases.length, 1);
  assert.equal(digest.cases[0].employeeCode, '191');
  assert.equal(digest.cases[0].rawPunches.length, 4);
  assert(digest.cases[0].flags.includes('back_to_back'));
});

// 13. Local smart auditor runs instantly without API key and catches key anomalies
test('13. runLocalAttendanceAudit catches back-to-back, missing, abnormal, and overtime anomalies', () => {
  const emp = makeEmp({ id: 'emp-191', employeeCode: '191', name: 'موظف 191' });
  const punches = [
    makePunch('2026-11-06', '20:00', 'in'),
    makePunch('2026-11-07', '08:00', 'out'),
    makePunch('2026-11-07', '08:00', 'in'),
    makePunch('2026-11-07', '16:00', 'out'),
    makePunch('2026-11-10', '08:05', 'in'),
  ];
  const records = pairEmployeePunches(punches, emp, initialShifts, initialCompanySettings);
  const res = runLocalAttendanceAudit(records, [emp], { '191': punches }, ['1in.xls', '1out.xls']);
  assert.equal(res.auditSource, 'local');
  assert.equal(res.analyzed_employees_count, 1);
  assert.equal(res.analyzed_records_count, records.length);
  assert(res.anomalies.some((a) => a.category === 'back_to_back'), 'Must detect back-to-back shift');
  assert(res.anomalies.some((a) => a.category === 'missing_punch'), 'Must detect missing checkout');
  assert(res.overall_health !== 'clean');
});

console.log(`\nALL ${passed} ATTENDANCE ENGINE TEST SUITES PASSED!`);
