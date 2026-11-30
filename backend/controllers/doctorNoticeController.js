import Doctor from '../models/Doctor.js'
import DoctorNotice from '../models/DoctorNotice.js'

const isValidDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const validateNoticeDetails = ({ title, reason, returnDate }) => {
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 120) {
    return 'A notice title of 1 to 120 characters is required.'
  }
  if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 500) {
    return 'A reason of 1 to 500 characters is required.'
  }
  if (!isValidDate(returnDate)) {
    return 'Provide a valid expected return date.'
  }

  return ''
}

export const listDoctorNotices = async (_req, res, next) => {
  try {
    const notices = await DoctorNotice.find().sort({ updatedAt: -1 }).lean()
    res.json(notices)
  } catch (error) {
    next(error)
  }
}

export const createDoctorNotice = async (req, res, next) => {
  try {
    const body = req.body ?? {}
    if (typeof body.doctorId !== 'string' || !body.doctorId.trim()) {
      return res.status(400).json({ message: 'Select a doctor for this notice.' })
    }

    const validationMessage = validateNoticeDetails(body)
    if (validationMessage) {
      return res.status(400).json({ message: validationMessage })
    }
    if (body.published != null && typeof body.published !== 'boolean') {
      return res.status(400).json({ message: 'Notice publication state must be a boolean.' })
    }

    const doctorId = body.doctorId.trim()
    const doctorExists = await Doctor.exists({ _id: doctorId })
    if (!doctorExists) {
      return res.status(404).json({ message: 'Doctor not found.' })
    }

    const notice = await DoctorNotice.create({
      doctorId,
      title: body.title.trim(),
      reason: body.reason.trim(),
      returnDate: body.returnDate,
      published: body.published ?? false,
    })

    res.status(201).json(notice)
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'A notice already exists for this doctor.' })
    }
    next(error)
  }
}

export const updateDoctorNotice = async (req, res, next) => {
  try {
    const body = req.body ?? {}
    const validationMessage = validateNoticeDetails(body)
    if (validationMessage) {
      return res.status(400).json({ message: validationMessage })
    }

    const notice = await DoctorNotice.findByIdAndUpdate(
      req.params.noticeId,
      {
        $set: {
          title: body.title.trim(),
          reason: body.reason.trim(),
          returnDate: body.returnDate,
        },
      },
      { new: true, runValidators: true },
    ).lean()

    if (!notice) {
      return res.status(404).json({ message: 'Doctor notice not found.' })
    }

    res.json(notice)
  } catch (error) {
    next(error)
  }
}

const setPublished = async (req, res, next, published) => {
  try {
    const notice = await DoctorNotice.findByIdAndUpdate(
      req.params.noticeId,
      { $set: { published } },
      { new: true, runValidators: true },
    ).lean()

    if (!notice) {
      return res.status(404).json({ message: 'Doctor notice not found.' })
    }

    res.json(notice)
  } catch (error) {
    next(error)
  }
}

export const publishDoctorNotice = (req, res, next) =>
  setPublished(req, res, next, true)

export const unpublishDoctorNotice = (req, res, next) =>
  setPublished(req, res, next, false)

export const deleteDoctorNotice = async (req, res, next) => {
  try {
    const notice = await DoctorNotice.findByIdAndDelete(req.params.noticeId).lean()
    if (!notice) {
      return res.status(404).json({ message: 'Doctor notice not found.' })
    }

    res.status(204).end()
  } catch (error) {
    next(error)
  }
}
