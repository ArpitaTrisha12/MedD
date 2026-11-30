import assert from 'node:assert/strict'
import test from 'node:test'
import Appointment from '../models/Appointment.js'
import Doctor from '../models/Doctor.js'
import DoctorNotice from '../models/DoctorNotice.js'
import {
  APPOINTMENT_TIMES,
  addUtcDays,
  calculateFee,
  createAppointment,
  formatDate,
  getAvailability,
  generateVisitingTimes,
  getVisitingTimesForDay,
} from '../controllers/appointmentController.js'

test('visiting hours generate hourly slots inside the configured range', () => {
  assert.deepEqual(
    generateVisitingTimes('09:30', '13:30'),
    ['09:30', '10:30', '11:30', '12:30'],
  )
  assert.deepEqual(generateVisitingTimes('18:00', '09:00'), [])
})

test('visiting times match the configured day and preserve legacy fallback', () => {
  const doctor = {
    visitingDays: [1, 3],
    visitingHours: [
      { day: 1, startTime: '09:00', endTime: '12:00' },
      { day: 3, startTime: '14:00', endTime: '17:00' },
    ],
  }

  assert.deepEqual(
    getVisitingTimesForDay(doctor, 1),
    ['09:00', '10:00', '11:00'],
  )
  assert.deepEqual(getVisitingTimesForDay(doctor, 2), [])
  assert.deepEqual(
    getVisitingTimesForDay({ visitingDays: [2] }, 2),
    APPOINTMENT_TIMES,
  )
})

test('appointment time list is fixed and valid', () => {
  assert.equal(APPOINTMENT_TIMES.length, 8)
  assert.equal(APPOINTMENT_TIMES.includes('09:00'), true)
  assert.equal(APPOINTMENT_TIMES.includes('17:00'), true)
})

test('advance date helpers format UTC dates', () => {
  const date = new Date('2026-11-21T12:00:00.000Z')
  assert.equal(formatDate(addUtcDays(date, 7)), '2026-11-28')
})

test('calculateFee applies the 300 discount only with qualifying appointment history', async () => {
  const originalFindOne = Appointment.findOne

  Appointment.findOne = () => ({
    lean: async () => ({
      _id: 'prior-appointment',
      appointmentDate: '2026-10-10',
    }),
  })

  try {
    assert.deepEqual(
      await calculateFee('patient-1', 'doc1', '2027-01-10'),
      { fee: 700, discountApplied: true },
    )
  } finally {
    Appointment.findOne = originalFindOne
  }
})

test('calculateFee returns 1000 without qualifying appointment history', async () => {
  const originalFindOne = Appointment.findOne

  Appointment.findOne = () => ({
    lean: async () => null,
  })

  try {
    assert.deepEqual(
      await calculateFee('patient-1', 'doc1', '2027-01-10'),
      { fee: 1000, discountApplied: false },
    )
  } finally {
    Appointment.findOne = originalFindOne
  }
})

test('published doctor notices hide availability and reject direct appointment creation', async () => {
  const originalDoctorFindById = Doctor.findById
  const originalNoticeFindOne = DoctorNotice.findOne
  const futureDate = formatDate(addUtcDays(new Date(), 10))
  const notice = {
    title: 'Medical Conference Notice',
    reason: 'Went for medical conference',
    returnDate: '2027-01-15',
    published: true,
  }
  const doctor = {
    _id: 'doc2',
    visitingDays: [new Date(`${futureDate}T00:00:00.000Z`).getUTCDay()],
    visitingHours: [],
  }
  let availabilityResponse
  let bookingStatus
  let bookingResponse

  Doctor.findById = () => ({ lean: async () => doctor })
  DoctorNotice.findOne = (query) => {
    assert.deepEqual(query, { doctorId: 'doc2' })
    return {
      select: () => ({ lean: async () => notice }),
    }
  }

  try {
    await getAvailability(
      { params: { doctorId: 'doc2' }, query: { date: futureDate } },
      {
        json(body) {
          availabilityResponse = body
        },
      },
      (error) => { throw error },
    )

    assert.deepEqual(availabilityResponse, {
      availableTimes: [],
      unavailable: true,
      noticeTitle: notice.title,
      reason: notice.reason,
      returnDate: notice.returnDate,
    })

    await createAppointment(
      {
        body: { doctorId: 'doc2', date: futureDate, time: '09:00' },
        user: { _id: 'patient-1' },
      },
      {
        status(status) {
          bookingStatus = status
          return this
        },
        json(body) {
          bookingResponse = body
        },
      },
      (error) => { throw error },
    )

    assert.equal(bookingStatus, 409)
    assert.equal(bookingResponse.noticeTitle, notice.title)
    assert.equal(bookingResponse.reason, notice.reason)
    assert.equal(bookingResponse.returnDate, notice.returnDate)
  } finally {
    Doctor.findById = originalDoctorFindById
    DoctorNotice.findOne = originalNoticeFindOne
  }
})

test('an unpublished notice restores normal booking even with legacy date fields', async () => {
  const originalDoctorFindById = Doctor.findById
  const originalNoticeFindOne = DoctorNotice.findOne
  const originalAppointmentFind = Appointment.find
  const futureDate = formatDate(addUtcDays(new Date(), 10))
  const weekday = new Date(`${futureDate}T00:00:00.000Z`).getUTCDay()
  let responseBody

  Doctor.findById = () => ({
    lean: async () => ({
      _id: 'doc1',
      visitingDays: [weekday],
      visitingHours: [],
      temporaryUnavailability: {
        startDate: futureDate,
        endDate: futureDate,
        returnDate: futureDate,
        reason: 'Legacy notice',
      },
    }),
  })
  DoctorNotice.findOne = () => ({
    select: () => ({
      lean: async () => ({
        title: 'Unpublished notice',
        reason: 'No longer unavailable',
        returnDate: futureDate,
        published: false,
      }),
    }),
  })
  Appointment.find = () => ({
    select: () => ({ lean: async () => [] }),
  })

  try {
    await getAvailability(
      { params: { doctorId: 'doc1' }, query: { date: futureDate } },
      {
        json(body) {
          responseBody = body
        },
      },
      (error) => { throw error },
    )

    assert.equal(responseBody.unavailable, false)
    assert.equal(responseBody.availableTimes.length, APPOINTMENT_TIMES.length)
  } finally {
    Doctor.findById = originalDoctorFindById
    DoctorNotice.findOne = originalNoticeFindOne
    Appointment.find = originalAppointmentFind
  }
})
