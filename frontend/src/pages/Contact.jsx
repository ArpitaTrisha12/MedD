import { useState } from 'react'
import { Link } from 'react-router-dom'
import { sendContactMessage } from '../services/contactApi'
import './Contact.css'

const contactItems = [
  {
    icon: 'mail',
    title: 'Email',
    value: 'medd129@gmail.com',
    href: 'mailto:medd129@gmail.com',
  },
  {
    icon: 'phone',
    title: 'Phone',
    value: '01870542237',
    href: 'tel:01870542237',
  },
  {
    icon: 'location',
    title: 'Address',
    value: 'Shahporan, Sylhet, Bangladesh',
  },
]

const ContactIcon = ({ name }) => {
  const icons = {
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
    phone: <><path d="M7 3H5a2 2 0 0 0-2 2c0 8.84 7.16 16 16 16a2 2 0 0 0 2-2v-2l-5-2-2 3a14 14 0 0 1-7-7l3-2-3-5Z" /></>,
    location: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
    send: <><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13" /></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {icons[name]}
    </svg>
  )
}

const Contact = () => {
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    subject: '',
    message: '',
  })
  const [submission, setSubmission] = useState({ status: 'idle', message: '' })

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    if (submission.status !== 'idle') {
      setSubmission({ status: 'idle', message: '' })
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmission({ status: 'submitting', message: '' })

    try {
      await sendContactMessage(form)
      setForm({ fullName: '', email: '', subject: '', message: '' })
      setSubmission({
        status: 'success',
        message: 'Thank you. Your message has been received by the MedD team.',
      })
    } catch (requestError) {
      setSubmission({
        status: 'error',
        message:
          requestError.response?.data?.message ||
          'We could not send your message. Please try again.',
      })
    }
  }

  return (
    <main className="contact-page">
      <section className="contact-hero">
        <div className="contact-hero-content">
          <span className="contact-eyebrow">HERE FOR YOUR HEALTH JOURNEY</span>
          <h1>Contact Us</h1>
          <p>
            Questions, feedback, or need a little help? Our team is ready to
            make your MedD experience a little easier.
          </p>
          <Link className="contact-home-link" to="/">
            Back to Home
            <ContactIcon name="arrow" />
          </Link>
        </div>
        <div className="contact-hero-decoration" aria-hidden="true">
          <span className="contact-decoration-cross">+</span>
          <span className="contact-decoration-ring" />
          <ContactIcon name="shield" />
        </div>
      </section>

      <section className="contact-content" aria-labelledby="contact-heading">
        <div className="contact-information">
          <div className="contact-section-heading">
            <span className="contact-eyebrow">GET IN TOUCH</span>
            <h2 id="contact-heading">We’d love to hear from you</h2>
            <p>
              Reach out using the details below, or send us a message and
              we’ll get back to you.
            </p>
          </div>

          <div className="contact-information-list">
            {contactItems.map((item) => (
              <article className="contact-information-card" key={item.title}>
                <span className="contact-information-icon">
                  <ContactIcon name={item.icon} />
                </span>
                <div>
                  <h3>{item.title}</h3>
                  {item.href ? (
                    <a href={item.href}>{item.value}</a>
                  ) : (
                    <p>{item.value}</p>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="contact-privacy-note">
            <ContactIcon name="shield" />
            <p>Your message is handled with care and kept private.</p>
          </div>
        </div>

        <form className="contact-form" onSubmit={handleSubmit}>
          <div className="contact-form-heading">
            <span className="contact-form-icon">
              <ContactIcon name="send" />
            </span>
            <div>
              <h2>Send us a message</h2>
              <p>Fill in the form and we’ll be in touch.</p>
            </div>
          </div>

          <div className="contact-form-grid">
            <div className="contact-field">
              <label htmlFor="contact-name">Full Name</label>
              <input
                autoComplete="name"
                id="contact-name"
                name="fullName"
                type="text"
                value={form.fullName}
                onChange={handleChange}
                placeholder="Your full name"
                minLength={2}
                maxLength={100}
                required
              />
            </div>
            <div className="contact-field">
              <label htmlFor="contact-email">Email Address</label>
              <input
                autoComplete="email"
                id="contact-email"
                name="email"
                type="email"
                value={form.email}
                onChange={handleChange}
                placeholder="you@example.com"
                maxLength={254}
                required
              />
            </div>
          </div>

          <div className="contact-field">
            <label htmlFor="contact-subject">Subject</label>
            <input
              id="contact-subject"
              name="subject"
              type="text"
              value={form.subject}
              onChange={handleChange}
              placeholder="What can we help with?"
              minLength={3}
              maxLength={120}
              required
            />
          </div>

          <div className="contact-field">
            <label htmlFor="contact-message">Message</label>
            <textarea
              id="contact-message"
              name="message"
              value={form.message}
              onChange={handleChange}
              placeholder="Share a few details so we can help..."
              minLength={10}
              maxLength={5000}
              rows={6}
              required
            />
            <span className="contact-character-count">
              {form.message.length}/5000 characters
            </span>
          </div>

          <button
            className="contact-submit"
            type="submit"
            disabled={submission.status === 'submitting'}
          >
            {submission.status === 'submitting' ? 'Sending...' : 'Send Message'}
            {submission.status !== 'submitting' && <ContactIcon name="arrow" />}
          </button>

          {submission.message && (
            <p
              className={`contact-feedback ${submission.status}`}
              role={submission.status === 'error' ? 'alert' : 'status'}
            >
              {submission.message}
            </p>
          )}
        </form>
      </section>

      <div className="contact-back-row">
        <Link to="/">Return to the MedD homepage</Link>
      </div>
    </main>
  )
}

export default Contact
