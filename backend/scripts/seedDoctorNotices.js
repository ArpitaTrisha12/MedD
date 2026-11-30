import 'dotenv/config'
import mongoose from 'mongoose'
import connectDB from '../config/db.js'
import Doctor from '../models/Doctor.js'
import DoctorNotice from '../models/DoctorNotice.js'

const initialNotices = [
  {
    doctorId: 'doc1',
    doctorName: 'Dr. Md. Rahim Uddin',
    title: 'Temporary Leave Notice',
    reason: 'Temporary leave',
    returnDate: '2026-12-21',
    published: true,
  },
  {
    doctorId: 'doc2',
    doctorName: 'Dr. Nusrat Jahan',
    title: 'Medical Conference Notice',
    reason: 'Went for medical conference',
    returnDate: '2027-01-15',
    published: true,
  },
]

const clearMigratedTemporaryUnavailability = async () => {
  const result = await Doctor.updateOne(
    { _id: 'doc1' },
    { $unset: { temporaryUnavailability: 1 } },
  )

  if (result.matchedCount !== 1) {
    throw new Error('Unable to clear the migrated legacy unavailability for doc1.')
  }
}

const seedDoctorNotices = async () => {
  try {
    await connectDB()

    const doctorIds = initialNotices.map((notice) => notice.doctorId)
    const doctors = await Doctor.find({ _id: { $in: doctorIds } })
      .select('_id name')
      .lean()
    const foundDoctors = new Map(doctors.map((doctor) => [doctor._id, doctor.name]))

    for (const notice of initialNotices) {
      if (foundDoctors.get(notice.doctorId) !== notice.doctorName) {
        throw new Error(`Expected existing doctor profile ${notice.doctorName} (${notice.doctorId}).`)
      }
    }

    const existingNotices = await DoctorNotice.find().select('doctorId').lean()
    if (existingNotices.length > 0) {
      const expectedIds = new Set(doctorIds)
      const alreadySeeded =
        existingNotices.length === initialNotices.length &&
        existingNotices.every((notice) => expectedIds.has(notice.doctorId))

      if (alreadySeeded) {
        await clearMigratedTemporaryUnavailability()
        console.log('The two initial doctor notices are present and legacy unavailability is cleared.')
        return
      }

      throw new Error('Doctor notices already exist; refusing to alter existing notice data.')
    }

    await DoctorNotice.insertMany(
      initialNotices.map(({ doctorName: _doctorName, ...notice }) => notice),
      { ordered: true },
    )
    await clearMigratedTemporaryUnavailability()
    console.log('Published initial notices for Dr. Md. Rahim Uddin and Dr. Nusrat Jahan.')
  } finally {
    await mongoose.disconnect()
  }
}

seedDoctorNotices().catch((error) => {
  console.error('Doctor notice initialization failed:', error.message)
  process.exitCode = 1
})
