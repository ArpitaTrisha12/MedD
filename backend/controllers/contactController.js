import ContactMessage from '../models/ContactMessage.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const createContactMessage = async (req, res, next) => {
  try {
    const fullName = typeof req.body?.fullName === 'string'
      ? req.body.fullName.trim()
      : ''
    const email = typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : ''
    const subject = typeof req.body?.subject === 'string'
      ? req.body.subject.trim()
      : ''
    const message = typeof req.body?.message === 'string'
      ? req.body.message.trim()
      : ''

    if (
      fullName.length < 2 ||
      fullName.length > 100 ||
      !emailPattern.test(email) ||
      email.length > 254 ||
      subject.length < 3 ||
      subject.length > 120 ||
      message.length < 10 ||
      message.length > 5000
    ) {
      return res.status(400).json({
        message: 'Provide a valid name, email, subject, and message.',
      })
    }

    await ContactMessage.create({ fullName, email, subject, message })

    return res.status(201).json({
      message: 'Your message was received successfully.',
    })
  } catch (error) {
    return next(error)
  }
}
