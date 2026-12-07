import Appointment from '../models/Appointment.js'
import Doctor from '../models/Doctor.js'
import Patient from '../models/Patient.js'
import Admin from '../models/Admin.js'
import DoctorAccount from '../models/DoctorAccount.js'
import Payment from '../models/Payment.js'
import HealthReport from '../models/HealthReport.js'

const isUpcoming = (appointment) =>
  appointment.status !== 'Cancelled' &&
  appointment.status !== 'Completed'

export const getHomepageStats = async (_req, res, next) => {
  try {
    const [doctors, patients, patientEmails, doctorEmails, adminEmails, completedAppointments] =
      await Promise.all([
        Doctor.countDocuments(),
        Patient.countDocuments(),
        Patient.distinct('email'),
        DoctorAccount.distinct('email'),
        Admin.distinct('email'),
        Appointment.countDocuments({ status: 'Completed' }),
      ])
    const registeredEmails = new Set(
      [...patientEmails, ...doctorEmails, ...adminEmails]
        .map((email) => email.toLowerCase()),
    )

    res.json({
      doctors,
      patients,
      users: registeredEmails.size,
      completedAppointments,
    })
  } catch (error) {
    next(error)
  }
}

export const getDashboard = async (req, res, next) => {
  try {
    if (req.accountRole === 'Patient') {
      const appointments = await Appointment.find({ patient: req.user._id })
        .sort({ appointmentDate: 1, appointmentTime: 1 })
        .lean()
      const upcoming = appointments.filter(isUpcoming)

      return res.json({
        role: 'Patient',
        summary: {
          totalAppointments: appointments.length,
          upcomingAppointments: upcoming.length,
          completedAppointments: appointments.filter((item) => item.status === 'Completed').length,
        },
        nextAppointment: upcoming[0] || null,
        recentAppointments: appointments.slice(-5).reverse(),
      })
    }

    if (req.accountRole === 'Doctor') {
      const appointments = req.user.doctorId
        ? await Appointment.find({ doctor: req.user.doctorId })
          .populate('patient', 'fullName email')
          .sort({ appointmentDate: 1, appointmentTime: 1 })
          .lean()
        : []
      const recentAppointments = appointments.slice(-5).reverse()
      const paidPayments = recentAppointments.length
        ? await Payment.find({
          appointment: { $in: recentAppointments.map((item) => item._id) },
          status: 'Paid',
        }).select('appointment').lean()
        : []
      const paidAppointmentIds = new Set(
        paidPayments.map((item) => String(item.appointment)),
      )
      const today = new Date().toISOString().slice(0, 10)
      const visitedPatients = [...new Map(
        appointments
          .filter((item) => item.patient && item.status === 'Completed')
          .map((item) => [String(item.patient._id), item.patient]),
      ).values()]
      const relevantPatients = [...new Map(
        appointments
          .filter((item) => item.patient && item.status !== 'Cancelled')
          .map((item) => [String(item.patient._id), item.patient]),
      ).values()]
      const reportPatients = relevantPatients.map((patient) => patient._id)
      const unreadReports = req.user.doctorId && reportPatients.length
        ? await HealthReport.countDocuments({
          patient: { $in: reportPatients },
          seenBy: { $nin: [req.user.doctorId] },
        })
        : 0
      const doctorReports = req.user.doctorId && reportPatients.length
        ? await HealthReport.find({ patient: { $in: reportPatients } })
          .populate('patient', 'fullName email')
          .sort({ reportDate: -1, createdAt: -1 })
          .lean()
        : []

      return res.json({
        role: 'Doctor',
        summary: {
          totalAppointments: appointments.length,
          todayAppointments: appointments.filter(
            (item) => item.appointmentDate === today && item.status !== 'Cancelled',
          ).length,
          pendingAppointments: appointments.filter((item) => item.status === 'Pending').length,
          reports: unreadReports,
          visitedPatients: visitedPatients.length,
        },
        doctorId: req.user.doctorId || null,
        patients: relevantPatients,
        visitedPatientRecords: visitedPatients.map((patient) => {
          const patientAppointments = appointments.filter(
            (item) => item.patient &&
              String(item.patient._id) === String(patient._id) &&
              item.status === 'Completed',
          )
          return {
            patient,
            appointments: patientAppointments.map((item) => ({
              _id: item._id,
              appointmentDate: item.appointmentDate,
              appointmentTime: item.appointmentTime,
              status: item.status,
            })),
          }
        }),
        healthReports: doctorReports.map((report) => ({
          ...report,
          status: (report.seenBy || []).some(
            (doctorId) => String(doctorId) === String(req.user.doctorId),
          ) ? 'Seen' : 'Unread',
        })),
        recentAppointments: recentAppointments.map((item) => ({
          ...item,
          paymentStatus: paidAppointmentIds.has(String(item._id)) ? 'Paid' : 'Unpaid',
        })),
      })
    }

    const [patients, doctors, admins, appointments] = await Promise.all([
      Patient.countDocuments(),
      Doctor.countDocuments(),
      Admin.countDocuments(),
      Appointment.countDocuments(),
    ])

    res.json({
      role: 'Admin',
      summary: {
        patients,
        doctors,
        admins,
        appointments,
        pendingAppointments: await Appointment.countDocuments({ status: 'Pending' }),
        cancelledAppointments: await Appointment.countDocuments({ status: 'Cancelled' }),
      },
      recentDoctors: await Doctor.find().sort({ order: 1 }).limit(5).lean(),
    })
  } catch (error) {
    next(error)
  }
}

export const getDoctorPatientRecord = async (req, res, next) => {
  try {
    if (!req.user.doctorId) {
      return res.status(403).json({
        message: 'This doctor account is not linked to a doctor profile.',
      })
    }

    const patientId = req.params.patientId
    const relationship = await Appointment.findOne({
      patient: patientId,
      doctor: req.user.doctorId,
      status: { $ne: 'Cancelled' },
    })
      .select('_id')
      .lean()

    if (!relationship) {
      return res.status(403).json({
        message: 'You can only access records for a patient with an existing appointment.',
      })
    }

    const patient = await Patient.findById(patientId)
      .select('_id fullName email phone age gender address')
      .lean()

    if (!patient) {
      return res.status(404).json({ message: 'Patient not found.' })
    }

    res.json({ patient })
  } catch (error) {
    next(error)
  }
}
