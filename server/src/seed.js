import { connectDb } from './config/db.js';
import { env } from './config/env.js';
import { School } from './models/School.js';
import { User } from './models/User.js';
import { SystemSettings } from './models/SystemSettings.js';
import { ClassModel } from './models/Class.js';
import { Subject } from './models/Subject.js';
import { Student } from './models/Student.js';
import { TeacherAssignment } from './models/TeacherAssignment.js';
import { AttendanceSession } from './models/AttendanceSession.js';
import { TeacherCheckIn } from './models/TeacherCheckIn.js';
import { Gradebook } from './models/Gradebook.js';
import { Invoice, Payment } from './models/Finance.js';
import { AuditLog } from './models/AuditLog.js';

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatMonth(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function getRecentSchoolDays(count = 5) {
  const days = [];
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  while (days.length < count) {
    const day = d.getDay();
    // Skip Friday (5) and Saturday (6) or Sunday (0)? Using Mon-Fri standard school week
    if (day !== 0 && day !== 6) {
      days.unshift(new Date(d));
    }
    d.setDate(d.getDate() - 1);
  }
  return days;
}

function getRecentMonths(count = 3) {
  const months = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(formatMonth(d));
  }
  return months;
}

function remarkForScore(score) {
  if (score >= 90) return 'Excellent';
  if (score >= 80) return 'Very Good';
  if (score >= 70) return 'Good';
  if (score >= 60) return 'Satisfactory';
  return 'Needs Improvement';
}

function calcAmountDue(baseTuition, feeTag, discountType, discountValue) {
  if (feeTag === 'scholarship') return 0;
  if (feeTag === 'discounted') {
    if (discountType === 'percent') {
      return Math.max(0, Math.round(baseTuition * (1 - discountValue / 100)));
    }
    if (discountType === 'amount') {
      return Math.max(0, baseTuition - discountValue);
    }
  }
  return baseTuition;
}

async function upsertUser(schoolId, data, plainPassword) {
  let user = await User.findOne({ schoolId, username: data.username });
  if (!user) {
    user = await User.create({
      schoolId,
      ...data,
      status: 'active',
      mustChangePassword: false,
      passwordHash: await User.hashPassword(plainPassword),
    });
    return { user, created: true };
  }
  return { user, created: false };
}

async function seed() {
  await connectDb();

  // 1. School
  let school = await School.findOne({ code: 'DEMO' });
  if (!school) {
    school = await School.create({
      name: env.defaultSchoolName,
      code: 'DEMO',
      isActive: true,
    });
    console.log('Created school:', school.name);
  }

  // 2. System Settings
  const academicYear = '2025-2026';
  const monthlyTuition = 100;
  let settings = await SystemSettings.findOne({ schoolId: school._id });
  if (!settings) {
    settings = await SystemSettings.create({
      schoolId: school._id,
      teacherCutoffTime: env.teacherCutoffTime,
      currency: 'USD',
      academicYear,
      monthlyTuition,
    });
    console.log('Created system settings');
  }

  // 3. Super Admin, Staff, Cashier
  const { user: admin } = await upsertUser(
    school._id,
    {
      username: env.seedAdmin.username,
      email: env.seedAdmin.email,
      fullName: 'Super Admin',
      role: 'super_admin',
    },
    env.seedAdmin.password
  );

  await upsertUser(
    school._id,
    {
      username: 'staff1',
      email: 'staff1@school.local',
      fullName: 'Abdiqadir Nur',
      role: 'staff',
      phone: '+252615000101',
    },
    'Staff@12345'
  );

  const { user: cashier } = await upsertUser(
    school._id,
    {
      username: 'cashier1',
      email: 'cashier1@school.local',
      fullName: 'Sahra Warsame',
      role: 'cashier',
      phone: '+252615000102',
    },
    'Cashier@12345'
  );

  // 4. Teachers
  const teacherDefs = [
    { username: 'teacher.ahmed', email: 'ahmed@school.local', fullName: 'Ahmed Hassan', phone: '+252615000201' },
    { username: 'teacher.amina', email: 'amina@school.local', fullName: 'Amina Yusuf', phone: '+252615000202' },
    { username: 'teacher.omar', email: 'omar@school.local', fullName: 'Omar Ali', phone: '+252615000203' },
    { username: 'teacher.halima', email: 'halima@school.local', fullName: 'Halima Farah', phone: '+252615000204' },
  ];

  const teachers = {};
  for (const t of teacherDefs) {
    const { user } = await upsertUser(
      school._id,
      { ...t, role: 'teacher' },
      'Teacher@12345'
    );
    teachers[t.username] = user;
  }
  const teacherList = Object.values(teachers);
  console.log(`Users ready: admin, staff1, cashier1, ${teacherList.length} teachers`);

  // 5. Classes
  const classDefs = [
    { name: 'Grade 7A', gradeLevel: '7', section: 'A' },
    { name: 'Grade 8A', gradeLevel: '8', section: 'A' },
    { name: 'Grade 9A', gradeLevel: '9', section: 'A' },
  ];

  const classes = {};
  for (const c of classDefs) {
    let cls = await ClassModel.findOne({ schoolId: school._id, name: c.name, academicYear });
    if (!cls) {
      cls = await ClassModel.create({ schoolId: school._id, ...c, academicYear, isActive: true });
    }
    classes[c.name] = cls;
  }
  const classList = Object.values(classes);
  console.log(`Classes ready: ${classList.map((c) => c.name).join(', ')}`);

  // 6. Subjects
  const subjectDefs = [
    { name: 'Mathematics', code: 'MATH' },
    { name: 'English', code: 'ENG' },
    { name: 'Science', code: 'SCI' },
    { name: 'Somali', code: 'SOM' },
    { name: 'Islamic Studies', code: 'ISL' },
    { name: 'Computer Science', code: 'ICT' },
  ];

  const subjects = {};
  for (const s of subjectDefs) {
    let subj = await Subject.findOne({ schoolId: school._id, code: s.code });
    if (!subj) {
      subj = await Subject.create({ schoolId: school._id, ...s, isActive: true });
    }
    subjects[s.code] = subj;
  }
  console.log(`Subjects ready: ${Object.keys(subjects).join(', ')}`);

  // 7. Teacher Assignments
  const assignmentDefs = [
    // Grade 7A
    { teacher: 'teacher.ahmed', cls: 'Grade 7A', subj: 'MATH' },
    { teacher: 'teacher.amina', cls: 'Grade 7A', subj: 'ENG' },
    { teacher: 'teacher.omar', cls: 'Grade 7A', subj: 'SCI' },
    { teacher: 'teacher.halima', cls: 'Grade 7A', subj: 'SOM' },
    { teacher: 'teacher.halima', cls: 'Grade 7A', subj: 'ISL' },
    { teacher: 'teacher.ahmed', cls: 'Grade 7A', subj: 'ICT' },
    // Grade 8A
    { teacher: 'teacher.ahmed', cls: 'Grade 8A', subj: 'MATH' },
    { teacher: 'teacher.amina', cls: 'Grade 8A', subj: 'ENG' },
    { teacher: 'teacher.omar', cls: 'Grade 8A', subj: 'SCI' },
    { teacher: 'teacher.halima', cls: 'Grade 8A', subj: 'SOM' },
    { teacher: 'teacher.omar', cls: 'Grade 8A', subj: 'ICT' },
    // Grade 9A
    { teacher: 'teacher.ahmed', cls: 'Grade 9A', subj: 'MATH' },
    { teacher: 'teacher.amina', cls: 'Grade 9A', subj: 'ENG' },
    { teacher: 'teacher.omar', cls: 'Grade 9A', subj: 'SCI' },
    { teacher: 'teacher.halima', cls: 'Grade 9A', subj: 'ISL' },
    { teacher: 'teacher.amina', cls: 'Grade 9A', subj: 'SOM' },
  ];

  for (const a of assignmentDefs) {
    await TeacherAssignment.updateOne(
      {
        schoolId: school._id,
        teacherId: teachers[a.teacher]._id,
        classId: classes[a.cls]._id,
        subjectId: subjects[a.subj]._id,
        academicYear,
      },
      { $setOnInsert: { schoolId: school._id, academicYear } },
      { upsert: true }
    );
  }
  console.log(`Teacher assignments ready: ${assignmentDefs.length}`);

  // 8. Students (15 total: 5 per class)
  const studentDefs = [
    // Grade 7A
    { studentId: 'S2025001', fullName: 'Mohamed Abdullahi', gender: 'male', dob: '2012-03-14', cls: 'Grade 7A', parent: { fullName: 'Abdullahi Ali', primaryPhone: '+252615100001', whatsappNumber: '+252615100001', relationship: 'Father' }, feeTag: 'standard' },
    { studentId: 'S2025002', fullName: 'Hodan Ibrahim', gender: 'female', dob: '2012-07-22', cls: 'Grade 7A', parent: { fullName: 'Ibrahim Nur', primaryPhone: '+252615100002', whatsappNumber: '+252615100002', relationship: 'Father' }, feeTag: 'scholarship' },
    { studentId: 'S2025003', fullName: 'Yusuf Abdirahman', gender: 'male', dob: '2012-01-09', cls: 'Grade 7A', parent: { fullName: 'Fadumo Hassan', primaryPhone: '+252615100003', whatsappNumber: '+252615100003', relationship: 'Mother' }, feeTag: 'discounted', discountType: 'percent', discountValue: 20 },
    { studentId: 'S2025004', fullName: 'Fartun Mohamed', gender: 'female', dob: '2012-11-02', cls: 'Grade 7A', parent: { fullName: 'Mohamed Farah', primaryPhone: '+252615100004', relationship: 'Father' }, feeTag: 'standard' },
    { studentId: 'S2025005', fullName: 'Abdikarim Muse', gender: 'male', dob: '2012-05-19', cls: 'Grade 7A', parent: { fullName: 'Muse Warsame', primaryPhone: '+252615100005', relationship: 'Father' }, feeTag: 'standard' },
    // Grade 8A
    { studentId: 'S2025006', fullName: 'Ifrah Ismail', gender: 'female', dob: '2011-04-11', cls: 'Grade 8A', parent: { fullName: 'Ismail Jama', primaryPhone: '+252615100006', whatsappNumber: '+252615100006', relationship: 'Father' }, feeTag: 'standard' },
    { studentId: 'S2025007', fullName: 'Hassan Omar', gender: 'male', dob: '2011-08-27', cls: 'Grade 8A', parent: { fullName: 'Omar Duale', primaryPhone: '+252615100007', relationship: 'Father' }, feeTag: 'discounted', discountType: 'amount', discountValue: 30 },
    { studentId: 'S2025008', fullName: 'Nimo Salad', gender: 'female', dob: '2011-02-15', cls: 'Grade 8A', parent: { fullName: 'Salad Shire', primaryPhone: '+252615100008', whatsappNumber: '+252615100008', relationship: 'Father' }, feeTag: 'standard' },
    { studentId: 'S2025009', fullName: 'Liban Aden', gender: 'male', dob: '2011-10-03', cls: 'Grade 8A', parent: { fullName: 'Asha Aden', primaryPhone: '+252615100009', relationship: 'Mother' }, feeTag: 'scholarship' },
    { studentId: 'S2025010', fullName: 'Khadija Mire', gender: 'female', dob: '2011-06-30', cls: 'Grade 8A', parent: { fullName: 'Mire Abdi', primaryPhone: '+252615100010', relationship: 'Father' }, feeTag: 'standard' },
    // Grade 9A
    { studentId: 'S2025011', fullName: 'Mustafa Khalif', gender: 'male', dob: '2010-03-08', cls: 'Grade 9A', parent: { fullName: 'Khalif Osman', primaryPhone: '+252615100011', whatsappNumber: '+252615100011', relationship: 'Father' }, feeTag: 'standard' },
    { studentId: 'S2025012', fullName: 'Ayan Warsame', gender: 'female', dob: '2010-09-17', cls: 'Grade 9A', parent: { fullName: 'Warsame Egal', primaryPhone: '+252615100012', relationship: 'Father' }, feeTag: 'discounted', discountType: 'percent', discountValue: 25 },
    { studentId: 'S2025013', fullName: 'Dahir Gelle', gender: 'male', dob: '2010-12-05', cls: 'Grade 9A', parent: { fullName: 'Gelle Hirsi', primaryPhone: '+252615100013', relationship: 'Father' }, feeTag: 'standard' },
    { studentId: 'S2025014', fullName: 'Zamzam Barre', gender: 'female', dob: '2010-01-25', cls: 'Grade 9A', parent: { fullName: 'Barre Qasim', primaryPhone: '+252615100014', whatsappNumber: '+252615100014', relationship: 'Father' }, feeTag: 'standard' },
    { studentId: 'S2025015', fullName: 'Sharmaarke Dirie', gender: 'male', dob: '2010-07-12', cls: 'Grade 9A', parent: { fullName: 'Dirie Awil', primaryPhone: '+252615100015', relationship: 'Father' }, feeTag: 'standard' },
  ];

  const studentsByClass = { 'Grade 7A': [], 'Grade 8A': [], 'Grade 9A': [] };
  const allStudents = [];

  for (let i = 0; i < studentDefs.length; i += 1) {
    const s = studentDefs[i];
    let student = await Student.findOne({ schoolId: school._id, studentId: s.studentId });
    if (!student) {
      student = await Student.create({
        schoolId: school._id,
        studentId: s.studentId,
        fullName: s.fullName,
        gender: s.gender,
        dateOfBirth: new Date(s.dob),
        classId: classes[s.cls]._id,
        parent: s.parent,
        feeTag: s.feeTag,
        discountType: s.discountType || null,
        discountValue: s.discountValue || 0,
        status: 'active',
      });
    }

    // Create student portal login accounts for first 3 students (S2025001, S2025002, S2025003)
    if (i < 3) {
      const { user: studentUser } = await upsertUser(
        school._id,
        {
          username: s.studentId.toLowerCase(),
          email: `${s.studentId.toLowerCase()}@school.local`,
          fullName: s.fullName,
          role: 'student',
          studentRef: student._id,
        },
        'Student@12345'
      );
      if (!student.userId) {
        student.userId = studentUser._id;
        await student.save();
      }
    }

    studentsByClass[s.cls].push(student);
    allStudents.push(student);
  }
  console.log(`Students ready: ${allStudents.length} (3 with student portal login)`);

  // 9. Attendance Sessions (5 recent school days x 3 classes x 2 slots)
  const schoolDays = getRecentSchoolDays(5);
  let attendanceCount = 0;

  for (let dIdx = 0; dIdx < schoolDays.length; dIdx += 1) {
    const dateStr = formatDate(schoolDays[dIdx]);
    for (let cIdx = 0; cIdx < classList.length; cIdx += 1) {
      const cls = classList[cIdx];
      const clsStudents = studentsByClass[cls.name];

      for (const slot of [1, 2]) {
        const existing = await AttendanceSession.findOne({
          schoolId: school._id,
          classId: cls._id,
          date: dateStr,
          slot,
        });
        if (existing) continue;

        const marks = clsStudents.map((st, sIdx) => {
          let status = 'present';
          let note = undefined;
          let excusedBy = undefined;
          let excusedAt = undefined;

          const seedVal = (dIdx + cIdx + sIdx + slot) % 13;
          if (seedVal === 0) {
            status = 'absent';
            note = 'Parent notified absence';
          } else if (seedVal === 4) {
            status = 'late';
            note = 'Arrived 15 mins late';
          } else if (seedVal === 8 && slot === 2) {
            status = 'truant';
            note = 'Absent in slot 2 after attending slot 1';
          } else if (seedVal === 10) {
            status = 'excused';
            note = 'Medical appointment';
            excusedBy = admin._id;
            excusedAt = new Date(schoolDays[dIdx]);
          }

          return { studentId: st._id, status, note, excusedBy, excusedAt };
        });

        await AttendanceSession.create({
          schoolId: school._id,
          classId: cls._id,
          date: dateStr,
          slot,
          marks,
          submittedBy: teacherList[(cIdx + slot) % teacherList.length]._id,
          submittedAt: new Date(schoolDays[dIdx]),
        });
        attendanceCount += 1;
      }
    }
  }
  console.log(`Attendance sessions created: ${attendanceCount}`);

  // 10. Teacher Check-Ins (5 recent school days x 4 teachers)
  let checkInCount = 0;
  for (let dIdx = 0; dIdx < schoolDays.length; dIdx += 1) {
    const dayDate = schoolDays[dIdx];
    const dateStr = formatDate(dayDate);

    for (let tIdx = 0; tIdx < teacherList.length; tIdx += 1) {
      const teacher = teacherList[tIdx];
      const existing = await TeacherCheckIn.findOne({
        schoolId: school._id,
        teacherId: teacher._id,
        date: dateStr,
      });
      if (existing) continue;

      const isLate = (dIdx + tIdx) % 4 === 2;
      const clockInAt = new Date(dayDate);
      if (isLate) {
        clockInAt.setHours(7, 40 + (tIdx * 4), 0, 0);
      } else {
        clockInAt.setHours(7, 10 + (tIdx * 5), 0, 0);
      }

      await TeacherCheckIn.create({
        schoolId: school._id,
        teacherId: teacher._id,
        date: dateStr,
        clockInAt,
        isLate,
        cutoffTime: settings.teacherCutoffTime,
      });
      checkInCount += 1;
    }
  }
  console.log(`Teacher check-ins created: ${checkInCount}`);

  // 11. Gradebooks (mix of released, locked, and draft across classes & subjects)
  const gradebookPlans = [
    // Term 1 - Released (shows up in student report cards & academic reports)
    { cls: 'Grade 7A', subj: 'MATH', teacher: 'teacher.ahmed', term: 'Term 1', title: 'Midterm Exam', status: 'released', base: 72 },
    { cls: 'Grade 7A', subj: 'ENG', teacher: 'teacher.amina', term: 'Term 1', title: 'Midterm Exam', status: 'released', base: 76 },
    { cls: 'Grade 7A', subj: 'SCI', teacher: 'teacher.omar', term: 'Term 1', title: 'Final Exam', status: 'released', base: 74 },
    { cls: 'Grade 7A', subj: 'SOM', teacher: 'teacher.halima', term: 'Term 1', title: 'Final Exam', status: 'released', base: 80 },
    { cls: 'Grade 8A', subj: 'MATH', teacher: 'teacher.ahmed', term: 'Term 1', title: 'Midterm Exam', status: 'released', base: 70 },
    { cls: 'Grade 8A', subj: 'ENG', teacher: 'teacher.amina', term: 'Term 1', title: 'Final Exam', status: 'released', base: 78 },
    { cls: 'Grade 8A', subj: 'SCI', teacher: 'teacher.omar', term: 'Term 1', title: 'Final Exam', status: 'released', base: 75 },
    { cls: 'Grade 9A', subj: 'MATH', teacher: 'teacher.ahmed', term: 'Term 1', title: 'Final Exam', status: 'released', base: 68 },
    { cls: 'Grade 9A', subj: 'ENG', teacher: 'teacher.amina', term: 'Term 1', title: 'Final Exam', status: 'released', base: 77 },
    { cls: 'Grade 9A', subj: 'ISL', teacher: 'teacher.halima', term: 'Term 1', title: 'Midterm Exam', status: 'released', base: 84 },
    // Term 2 - Locked (ready for admin to release)
    { cls: 'Grade 7A', subj: 'ICT', teacher: 'teacher.ahmed', term: 'Term 2', title: 'Quiz 1', status: 'locked', base: 79 },
    { cls: 'Grade 8A', subj: 'ICT', teacher: 'teacher.omar', term: 'Term 2', title: 'Quiz 1', status: 'locked', base: 73 },
    // Term 2 - Draft (teachers can edit and lock)
    { cls: 'Grade 7A', subj: 'MATH', teacher: 'teacher.ahmed', term: 'Term 2', title: 'Midterm Exam', status: 'draft', base: 71 },
    { cls: 'Grade 9A', subj: 'SCI', teacher: 'teacher.omar', term: 'Term 2', title: 'Midterm Exam', status: 'draft', base: 74 },
  ];

  let gradebookCount = 0;
  for (let gIdx = 0; gIdx < gradebookPlans.length; gIdx += 1) {
    const plan = gradebookPlans[gIdx];
    const cls = classes[plan.cls];
    const subj = subjects[plan.subj];
    const teacher = teachers[plan.teacher];

    const existing = await Gradebook.findOne({
      schoolId: school._id,
      classId: cls._id,
      subjectId: subj._id,
      term: plan.term,
      academicYear,
      title: plan.title,
    });
    if (existing) continue;

    const entries = studentsByClass[plan.cls].map((st, sIdx) => {
      const score = Math.min(98, Math.max(52, plan.base + ((sIdx * 7 + gIdx * 5) % 25) - 6));
      return {
        studentId: st._id,
        score,
        maxScore: 100,
        remark: remarkForScore(score),
      };
    });

    const now = new Date();
    await Gradebook.create({
      schoolId: school._id,
      classId: cls._id,
      subjectId: subj._id,
      teacherId: teacher._id,
      term: plan.term,
      academicYear,
      title: plan.title,
      entries,
      status: plan.status,
      submittedAt: plan.status !== 'draft' ? now : undefined,
      releasedAt: plan.status === 'released' ? now : undefined,
      releasedBy: plan.status === 'released' ? admin._id : undefined,
    });
    gradebookCount += 1;
  }
  console.log(`Gradebooks created: ${gradebookCount}`);

  // 12. Finance: Invoices & Payments (last 3 months)
  const months = getRecentMonths(3);
  const methods = ['cash', 'mobile_money', 'card'];
  let invoiceCount = 0;
  let paymentCount = 0;

  for (let mIdx = 0; mIdx < months.length; mIdx += 1) {
    const month = months[mIdx];
    for (let sIdx = 0; sIdx < allStudents.length; sIdx += 1) {
      const st = allStudents[sIdx];
      const existing = await Invoice.findOne({ schoolId: school._id, studentId: st._id, month });
      if (existing) continue;

      const amountDue = calcAmountDue(
        monthlyTuition,
        st.feeTag,
        st.discountType,
        st.discountValue
      );

      let amountPaid = 0;
      let status = 'unpaid';
      let notes = '';

      if (st.feeTag === 'scholarship') {
        status = 'waived';
        notes = 'Full scholarship';
      } else if (mIdx === 0) {
        // Oldest month: mostly paid, a couple waived/partial
        if (sIdx % 7 === 0) {
          amountPaid = Math.round(amountDue * 0.5);
          status = 'partial';
          notes = 'Half paid';
        } else {
          amountPaid = amountDue;
          status = 'paid';
        }
      } else if (mIdx === 1) {
        // Previous month: mix of paid, partial, unpaid
        if (sIdx % 5 === 0) {
          amountPaid = 0;
          status = 'unpaid';
        } else if (sIdx % 3 === 0) {
          amountPaid = Math.round(amountDue * 0.6);
          status = 'partial';
          notes = 'Installment received';
        } else {
          amountPaid = amountDue;
          status = 'paid';
        }
      } else {
        // Current month: mix of paid, partial, unpaid
        if (sIdx % 3 === 0) {
          amountPaid = amountDue;
          status = 'paid';
        } else if (sIdx % 4 === 1) {
          amountPaid = Math.round(amountDue * 0.5);
          status = 'partial';
          notes = 'Deposit paid';
        } else {
          amountPaid = 0;
          status = 'unpaid';
        }
      }

      const invoice = await Invoice.create({
        schoolId: school._id,
        studentId: st._id,
        month,
        amountDue,
        amountPaid,
        status,
        feeTagSnapshot: st.feeTag,
        notes,
      });
      invoiceCount += 1;

      if (amountPaid > 0) {
        const receiptNumber = `RCP-${month.replace('-', '')}-${st.studentId}`;
        const existingPay = await Payment.findOne({ receiptNumber });
        if (!existingPay) {
          await Payment.create({
            schoolId: school._id,
            invoiceId: invoice._id,
            studentId: st._id,
            amount: amountPaid,
            method: methods[(mIdx + sIdx) % methods.length],
            receivedBy: cashier._id,
            receiptNumber,
            note: `Tuition payment for ${month}`,
          });
          paymentCount += 1;
        }
      }
    }
  }
  console.log(`Invoices created: ${invoiceCount}, Payments created: ${paymentCount}`);

  // 13. Sample Audit Logs (only if none exist yet for seed)
  const existingLogs = await AuditLog.countDocuments({ schoolId: school._id });
  if (existingLogs === 0) {
    await AuditLog.insertMany([
      {
        schoolId: school._id,
        actorId: admin._id,
        action: 'SEED_DATABASE',
        entity: 'School',
        entityId: String(school._id),
        after: { classes: 3, subjects: 6, students: 15, teachers: 4 },
        ip: '127.0.0.1',
      },
      {
        schoolId: school._id,
        actorId: admin._id,
        action: 'RELEASE_GRADEBOOK',
        entity: 'Gradebook',
        after: { term: 'Term 1', status: 'released' },
        ip: '127.0.0.1',
      },
      {
        schoolId: school._id,
        actorId: cashier._id,
        action: 'RECORD_PAYMENT',
        entity: 'Payment',
        after: { month: months[months.length - 1], method: 'mobile_money' },
        ip: '127.0.0.1',
      },
    ]);
    console.log('Sample audit logs created: 3');
  }

  console.log('\nFull seed complete!');
  console.log('--- Test Accounts ---');
  console.log(`Super Admin : ${env.seedAdmin.username} / ${env.seedAdmin.password}`);
  console.log('Staff       : staff1 / Staff@12345');
  console.log('Cashier     : cashier1 / Cashier@12345');
  console.log('Teachers    : teacher.ahmed, teacher.amina, teacher.omar, teacher.halima / Teacher@12345');
  console.log('Students    : s2025001, s2025002, s2025003 / Student@12345');
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
