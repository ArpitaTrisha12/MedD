import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { doctorImages } from '../assets/assets'
import { fetchDoctorById } from '../services/doctorApi'
import {
  createAppointment,
  fetchAppointmentAvailability,
} from '../services/appointmentApi'
import { initiatePayment } from '../services/paymentApi'
import { fetchDoctorReviews } from '../services/reviewApi'
import useAuth from '../context/useAuth'
import { formatTime12Hour } from '../utils/formatTime'
import './Appointment.css'

const PAYMENT_METHODS = [
  { id: 'bkash', name: 'bKash', logo: '/payment-logos/bkash.svg' },
  { id: 'nagad', name: 'Nagad', logo: '/payment-logos/nagad.svg' },
  { id: 'card', name: 'Credit/Debit Card' },
]

const WEEK_DAYS = [
  { day: 6, name: 'Saturday' },
  { day: 0, name: 'Sunday' },
  { day: 1, name: 'Monday' },
  { day: 2, name: 'Tuesday' },
  { day: 3, name: 'Wednesday' },
  { day: 4, name: 'Thursday' },
  { day: 5, name: 'Friday' },
]

const formatDateInput = (date) => date.toISOString().slice(0, 10)

const addDays = (date, days) => {
  const result = new Date(date)
  result.setUTCDate(result.getUTCDate() + days)
  return result
}

const Appointment = () => {
  const { docId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [doctor, setDoctor] = useState(null)
  const [loadingDoctor, setLoadingDoctor] = useState(true)
  const [doctorError, setDoctorError] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [availableTimes, setAvailableTimes] = useState([])
  const [availabilityMessage, setAvailabilityMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState(null)
  const [selectedMethod, setSelectedMethod] = useState('bkash')
  const [cardBrand, setCardBrand] = useState('visa')
  const [paymentError, setPaymentError] = useState('')
  const [startingPayment, setStartingPayment] = useState(false)
  const [doctorReviewState, setDoctorReviewState] = useState({
    doctorId: '',
    reviews: [],
    error: '',
  })

  const minimumDate = useMemo(
    () => formatDateInput(addDays(new Date(), 7)),
    [],
  )
  const doctorNotice = doctor?.notice?.published ? doctor.notice : null
  const hasCurrentDoctorReviews = doctorReviewState.doctorId === docId
  const doctorReviews = hasCurrentDoctorReviews ? doctorReviewState.reviews : []
  const reviewsError = hasCurrentDoctorReviews ? doctorReviewState.error : ''
  const reviewsLoading = Boolean(
    doctor && user?.role === 'Patient' && !hasCurrentDoctorReviews,
  )

  useEffect(() => {
    const controller = new AbortController()

    fetchDoctorById(docId, controller.signal)
      .then(setDoctor)
      .catch((error) => {
        if (!controller.signal.aborted) {
          setDoctorError(
            error.response?.data?.message ||
            'Unable to load this doctor’s details.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingDoctor(false)
        }
      })

    return () => controller.abort()
  }, [docId])

  useEffect(() => {
    if (!doctor || user?.role !== 'Patient') return undefined

    const controller = new AbortController()
    fetchDoctorReviews(docId, controller.signal)
      .then((reviews) => setDoctorReviewState({
        doctorId: docId,
        reviews,
        error: '',
      }))
      .catch((error) => {
        if (!controller.signal.aborted) {
          setDoctorReviewState({
            doctorId: docId,
            reviews: [],
            error: error.response?.data?.message ||
              'Unable to load reviews for this doctor.',
          })
        }
      })

    return () => controller.abort()
  }, [doctor, docId, user?.role])

  useEffect(() => {
    if (!doctor || !date) {
      return
    }

    const controller = new AbortController()

    fetchAppointmentAvailability(docId, date, controller.signal)
      .then((availability) => {
        setAvailableTimes(availability.availableTimes)
        if (availability.unavailable) {
          setAvailabilityMessage(
            `Temporarily unavailable. ${availability.reason ? `${availability.reason}. ` : ''}${availability.returnDate ? `Expected return: ${availability.returnDate}.` : ''}`,
          )
        } else if (availability.availableTimes.length === 0) {
          setAvailabilityMessage('No appointment slots are currently available on this date.')
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setAvailabilityMessage(
            error.response?.data?.message ||
            'Unable to check availability for this date.',
          )
        }
      })

    return () => controller.abort()
  }, [doctor, docId, date])

  const submitBooking = async (event) => {
    event.preventDefault()
    setFormError('')
    setSuccess(null)

    if (!date || !time) {
      setFormError('Please select an appointment date and time.')
      return
    }

    setSubmitting(true)
    try {
      const appointment = await createAppointment({
        doctorId: docId,
        date,
        time,
      })
      setSuccess(appointment)
    } catch (error) {
      setFormError(
        error.response?.data?.message ||
        'Unable to create the appointment. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const startPayment = async () => {
    setPaymentError('')
    setStartingPayment(true)
    try {
      const checkout = await initiatePayment({
        appointmentId: success._id,
        method: selectedMethod,
        ...(selectedMethod === 'card' ? { cardBrand } : {}),
      })
      window.location.assign(checkout.checkoutUrl)
    } catch (error) {
      setPaymentError(
        error.response?.data?.message ||
        'Unable to start demo checkout. Your appointment remains pending.',
      )
    } finally {
      setStartingPayment(false)
    }
  }

  if (loadingDoctor) {
    return <p className="appointment-status" role="status">Loading doctor details...</p>
  }

  if (doctorError) {
    return <p className="appointment-status appointment-error" role="alert">{doctorError}</p>
  }

  return (
    <div className="appointment-page">
      <div className={`appointment-layout ${doctorNotice ? 'has-published-notice' : ''}`}>
        <section className="appointment-doctor-card">
          <div className="appointment-doctor-image">
            <img
              src={doctorImages[doctor.image] || doctor.image}
              alt={doctor.name}
            />
          </div>
          <div className="appointment-doctor-info">
            <p className="appointment-speciality">{doctor.speciality}</p>
            <h1>{doctor.name}</h1>
            <p>{doctor.degree} • {doctor.experience}</p>
            <p>{doctor.division} Division</p>
            {doctor.address && (
              <p>{doctor.address.line1}, {doctor.address.line2}</p>
            )}
            <div className="appointment-visiting-section">
              <p className="appointment-visiting-label">Visiting days</p>
              <div className="appointment-day-card-grid" aria-label="Doctor visiting days">
                {WEEK_DAYS.map(({ day, name }) => (
                  <div
                    key={day}
                    className={`appointment-day-card ${(doctor.visitingDays || []).includes(day) ? 'active' : ''}`}
                    aria-label={`${name}${(doctor.visitingDays || []).includes(day) ? ', visiting day' : ', unavailable day'}`}
                  >
                    {name}
                  </div>
                ))}
              </div>
            </div>
            <div className="appointment-fee">
              <span>Consultation fee</span>
              <strong>৳1,000</strong>
            </div>
            <p className="appointment-discount">
              Returning patient within 3 months: <strong>৳700</strong>
            </p>
          </div>
        </section>

        {doctorNotice && (
          <aside className="doctor-unavailability-notice" aria-labelledby="doctor-notice-title">
            <div className="doctor-unavailability-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m10.29 3.86-8.47 14.14A2 2 0 0 0 3.53 21h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                <path d="M12 9v4" />
                <path d="M12 17h.01" />
              </svg>
            </div>
            <p className="doctor-unavailability-label">IMPORTANT NOTICE</p>
            <h2 id="doctor-notice-title">{doctorNotice.title}</h2>
            <p className="doctor-unavailability-reason">{doctorNotice.reason}</p>
            <p className="doctor-unavailability-return">
              Expected return date <strong>{doctorNotice.returnDate}</strong>
            </p>
          </aside>
        )}

        <section className="appointment-booking-card">
          <div className="appointment-booking-heading">
            <span>ONLINE BOOKING</span>
            <h2>Book an Appointment</h2>
          </div>

          {success ? (
            <div className="appointment-success" role="status">
              <div className="appointment-payment-confirmation">
                <span>APPOINTMENT RESERVED</span>
                <h3>Payment is required to confirm your appointment</h3>
                <p>{success.appointmentDate} at {formatTime12Hour(success.appointmentTime)}</p>
              </div>

              <section className="payment-selection" aria-labelledby="payment-selection-title">
                <div className="payment-selection-heading">
                  <div>
                    <span>DEMO MODE — NO REAL CHARGE</span>
                    <h3 id="payment-selection-title">Choose a demo payment method</h3>
                  </div>
                  <span className="payment-pending-pill">Awaiting demo payment</span>
                </div>

                <div className="payment-method-grid">
                  {PAYMENT_METHODS.map((method) => (
                    <button
                      type="button"
                      key={method.id}
                      className={`payment-method-card ${selectedMethod === method.id ? 'selected' : ''}`}
                      aria-pressed={selectedMethod === method.id}
                      onClick={() => {
                        setSelectedMethod(method.id)
                        setPaymentError('')
                      }}
                    >
                      {method.logo ? (
                        <img src={method.logo} alt={`${method.name} logo`} />
                      ) : (
                        <div className="payment-card-logos" aria-label="Visa and Mastercard">
                          <img src="/payment-logos/visa.svg" alt="Visa logo" />
                          <img src="/payment-logos/mastercard.svg" alt="Mastercard logo" />
                        </div>
                      )}
                      <span className="payment-method-name">{method.name}</span>
                      <span className="payment-method-demo-badge">DEMO MODE</span>
                      <span className="payment-method-radio" aria-hidden="true">
                        {selectedMethod === method.id ? '✓' : ''}
                      </span>
                    </button>
                  ))}
                </div>

                {selectedMethod === 'card' && (
                  <fieldset className="payment-card-brand">
                    <legend>Choose card network</legend>
                    {[
                      { value: 'visa', label: 'Visa', logo: '/payment-logos/visa.svg' },
                      { value: 'mastercard', label: 'Mastercard', logo: '/payment-logos/mastercard.svg' },
                    ].map((brand) => (
                      <label key={brand.value} className={cardBrand === brand.value ? 'selected' : ''}>
                        <input
                          type="radio"
                          name="card-brand"
                          value={brand.value}
                          checked={cardBrand === brand.value}
                          onChange={() => setCardBrand(brand.value)}
                        />
                        <img src={brand.logo} alt="" />
                        <span>{brand.label}</span>
                      </label>
                    ))}
                  </fieldset>
                )}

                <div className="payment-summary">
                  <div><span>Consultation fee</span><strong>৳1,000</strong></div>
                  {success.discountApplied && (
                    <div className="payment-discount-line">
                      <span>Returning-patient discount</span><strong>−৳300</strong>
                    </div>
                  )}
                  <div className="payment-total">
                    <span>Amount due</span><strong>৳{success.fee}</strong>
                  </div>
                </div>

                {paymentError && (
                  <p className="payment-init-error" role="alert">{paymentError}</p>
                )}
                <p className="payment-security-note">
                  This is an academic demo. No payment gateway is contacted and no real money
                  is charged. Do not enter real payment credentials.
                </p>
                <button
                  type="button"
                  className="appointment-submit payment-continue"
                  onClick={startPayment}
                  disabled={startingPayment}
                >
                  {startingPayment ? 'Preparing demo checkout...' : 'Continue to demo checkout'}
                </button>
              </section>

              <button
                type="button"
                className="appointment-view-bookings"
                onClick={() => navigate('/my-appointments')}
              >
                View My Appointments
              </button>
            </div>
          ) : doctorNotice ? (
            <div className="appointment-booking-unavailable" role="status">
              <span>BOOKING UNAVAILABLE</span>
              <h3>Appointments are temporarily unavailable</h3>
              <p>{doctorNotice.title}: {doctorNotice.reason}</p>
              <strong>Expected return date: {doctorNotice.returnDate}</strong>
            </div>
          ) : (
            <form onSubmit={submitBooking}>
              <label htmlFor="appointment-date">Appointment date</label>
              <input
                id="appointment-date"
                type="date"
                min={minimumDate}
                value={date}
                onChange={(event) => {
                  setDate(event.target.value)
                  setAvailableTimes([])
                  setTime('')
                  setAvailabilityMessage('')
                  setFormError('')
                }}
                required
              />
              <p className="appointment-rule">
                Bookings must be at least 7 days ahead.
              </p>

              {availabilityMessage && (
                <p className="appointment-availability" role="status">
                  {availabilityMessage}
                </p>
              )}

              {availableTimes.length > 0 && (
                <>
                  <label>Available time</label>
                  <div className="appointment-time-grid">
                    {availableTimes.map((slot) => (
                      <button
                        type="button"
                        key={slot}
                        className={time === slot ? 'selected' : ''}
                        onClick={() => setTime(slot)}
                      >
                        {formatTime12Hour(slot)}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {formError && (
                <p className="appointment-form-error" role="alert">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                className="appointment-submit"
                disabled={submitting || !date || !time}
              >
                {submitting ? 'Booking...' : 'Book Appointment'}
              </button>
            </form>
          )}
        </section>
      </div>

      {user?.role === 'Patient' && (
        <section className="doctor-patient-reviews" aria-labelledby="doctor-reviews-title">
          <div className="doctor-patient-reviews-heading">
            <div>
              <span>PRIVATE PATIENT FEEDBACK</span>
              <h2 id="doctor-reviews-title">Patient reviews for {doctor.name}</h2>
            </div>
            <p>Visible only to signed-in patients.</p>
          </div>

          {reviewsLoading && <p role="status">Loading patient reviews...</p>}
          {reviewsError && <p className="doctor-review-error" role="alert">{reviewsError}</p>}
          {!reviewsLoading && !reviewsError && doctorReviews.length === 0 && (
            <p className="doctor-reviews-empty">No patient reviews for this doctor yet.</p>
          )}

          {!reviewsLoading && !reviewsError && doctorReviews.length > 0 && (
            <div className="doctor-patient-review-list">
              {doctorReviews.map((review) => (
                <article className="doctor-patient-review" key={review._id}>
                  <div className="doctor-patient-review-heading">
                    <strong>{review.name}</strong>
                    <span
                      className="doctor-patient-review-rating"
                      role="img"
                      aria-label={`${review.rating} out of 5`}
                    >
                      <span aria-hidden="true">
                        {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                      </span>
                      {review.rating}/5
                    </span>
                  </div>
                  <p>{review.message}</p>
                  {review.createdAt && (
                    <time dateTime={review.createdAt}>
                      {new Date(review.createdAt).toLocaleDateString()}
                    </time>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}

export default Appointment
