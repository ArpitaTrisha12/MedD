
import { useState, useEffect } from 'react'
import { assets, doctorImages, specialityData } from '../assets/assets'
import { useNavigate, useLocation } from 'react-router-dom'
import useAuth from '../context/useAuth'
import useDoctors from '../hooks/useDoctors'
import { createReview, fetchReviewRatings } from '../services/reviewApi'
import { fetchHomepageStats } from '../services/homepageApi'
import './Home.css'

const statisticItems = [
  { key: 'doctors', label: 'Registered Doctors', detail: 'Trusted specialists' },
  { key: 'patients', label: 'Total Patients', detail: 'People cared for' },
  { key: 'users', label: 'Registered Users', detail: 'Across MedD' },
  { key: 'completedAppointments', label: 'Completed Appointments', detail: 'Successful visits' },
]

const featureItems = [
  {
    icon: 'shield',
    title: 'Trusted & Secure',
    description: 'Your medical information is protected.',
  },
  {
    icon: 'support',
    title: '24/7 Support',
    description: 'Assistance when you need it.',
  },
  {
    icon: 'calendar',
    title: 'Easy Appointment',
    description: 'Book appointments easily.',
  },
  {
    icon: 'payment',
    title: 'Multiple Payments',
    description: 'Support for available payment methods.',
  },
]

const formatStatCount = (value) => {
  const count = Number(value)
  if (count < 10) return count.toLocaleString()

  const lowerBound = Math.floor(count / 5) * 5
  return `${lowerBound.toLocaleString()}+`
}

const HealthcareIcon = ({ name }) => {
  const paths = {
    doctors: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M20 8v6m-3-3h6" /></>,
    patients: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6m-3-3h6" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M16 3.2a4 4 0 0 1 0 7.6M22 21v-2a4 4 0 0 0-3-3.87" /></>,
    completedAppointments: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18m-13 5 2 2 4-4" /></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
    support: <><path d="M4 13v-2a8 8 0 0 1 16 0v2" /><path d="M4 13h3v6H6a2 2 0 0 1-2-2v-4Zm16 0h-3v6h1a2 2 0 0 0 2-2v-4Zm-8 8h2" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h.01" /></>,
    payment: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20m-16 5h4" /></>,
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  )
}

const Home = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const canBookAppointments = user?.role === 'Patient'
  const { doctors, isLoading, error } = useDoctors({ featured: true })
  const handleHeroAppointment = () => {
    const appointmentRoute = { pathname: '/doctors' }

    if (user?.role === 'Patient') {
      navigate(appointmentRoute)
      return
    }

    if (!user) {
      navigate('/login', { state: { from: appointmentRoute } })
      return
    }

    navigate('/dashboard')
  }

  const [review, setReview] = useState({
    name: user?.name || '',
    email: user?.email || '',
    doctorId: '',
    rating: 5,
    message: ''
  })
  const [reviewRatings, setReviewRatings] = useState([])
  const [ratingsError, setRatingsError] = useState('')
  const [reviewMessage, setReviewMessage] = useState('')
  const [homepageStats, setHomepageStats] = useState(null)
  const [statsError, setStatsError] = useState('')
  const ratingsByDoctor = new Map(
    reviewRatings.map(({ doctorId, rating, reviewCount }) => [
      doctorId,
      { rating: Number(rating), count: Number(reviewCount) },
    ]),
  )

  useEffect(() => {
    const controller = new AbortController()
    fetchHomepageStats(controller.signal)
      .then(setHomepageStats)
      .catch((requestError) => {
        if (controller.signal.aborted) return
        setStatsError(
          requestError.response?.data?.message ||
          'Homepage statistics are temporarily unavailable.',
        )
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchReviewRatings(controller.signal)
      .then(setReviewRatings)
      .catch((requestError) => {
        if (controller.signal.aborted) return
        setRatingsError(
          requestError.response?.data?.message ||
          'Doctor ratings are temporarily unavailable.',
        )
      })
    return () => controller.abort()
  }, [])

  // About section scrolling
  useEffect(() => {
    if (location.hash === '#more-doctors') {
      const timer = setTimeout(() => {
        document.getElementById(
          location.hash.substring(1)
        )?.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        })
      }, 150)

      return () => clearTimeout(timer)
    }
  }, [location.pathname, location.hash])

  const handleReviewSubmit = async (e) => {
    e.preventDefault()
    if (!user) {
      navigate('/login')
      return
    }
    if (user.role !== 'Patient') {
      setReviewMessage('Only Patient accounts can submit reviews.')
      return
    }

    setReviewMessage('')
    try {
      const savedReview = await createReview({
        name: review.name || user.name,
        doctorId: review.doctorId,
        rating: review.rating,
        message: review.message,
      })
      setRatingsError('')
      setReviewRatings((current) => {
        const existing = current.find((item) => item.doctorId === savedReview.doctorId)
        const previousCount = Number(existing?.reviewCount || 0)
        const nextCount = previousCount + 1
        const nextRating = (
          Number(existing?.rating || 0) * previousCount + Number(savedReview.rating)
        ) / nextCount
        const updatedRating = {
          doctorId: savedReview.doctorId,
          rating: nextRating,
          reviewCount: nextCount,
        }

        return existing
          ? current.map((item) => item.doctorId === savedReview.doctorId ? updatedRating : item)
          : [...current, updatedRating]
      })
      setReview((current) => ({ ...current, message: '', rating: 5 }))
      setReviewMessage('Your review was saved successfully.')
    } catch (requestError) {
      setReviewMessage(
        requestError.response?.data?.message ||
        'Unable to save your review.',
      )
    }
  }

  return (
    <div className="home">

      {/* Hero Section */}
      <section className="hero">

        <div className="hero-left">
          <span className="hero-eyebrow">YOUR HEALTH, OUR PRIORITY</span>
          <h1>
            Find the Best Doctors
            <br />
            Across Bangladesh
          </h1>

          <div className="hero-description">
            <img src={assets.group_profiles} alt="Three MedD doctors" />
            <p>
              Find qualified doctors across Bangladesh and book appointments
              according to your needs and preferred schedule.
            </p>
          </div>

          <button
            className="hero-button"
            onClick={handleHeroAppointment}
          >
            Book an Appointment
            <img src={assets.arrow_icon} alt="" />
          </button>
        </div>

        <div className="hero-right">
          <img src={assets.header_img} alt="MedD healthcare professionals" />
        </div>

      </section>

      <section className="home-statistics" aria-label="MedD healthcare statistics">
        {statisticItems.map((item) => (
          <article className="home-stat-card" key={item.key}>
            <span className="home-stat-icon">
              <HealthcareIcon name={item.key} />
            </span>
            <div className="home-stat-copy">
              <strong>
                {homepageStats
                  ? formatStatCount(homepageStats[item.key])
                  : statsError ? '—' : '...'}
              </strong>
              <h2>{item.label}</h2>
              <p>{item.detail}</p>
            </div>
          </article>
        ))}
        {statsError && <p className="stats-error" role="status">{statsError}</p>}
      </section>

      {/* Speciality Section */}
      <section className="speciality">

        <h2>Find by Speciality</h2>

        <p>
          Browse doctors based on your health needs and find the right
          specialist for your care.
        </p>

        <div className="speciality-list">
          {specialityData.map((item, index) => (
            <div
              className="speciality-item"
              key={index}
              onClick={() =>
                navigate(`/doctors?speciality=${encodeURIComponent(item.speciality)}`)
              }
            >
              <img src={item.image} alt={item.speciality} />
              <p>{item.speciality}</p>
            </div>
          ))}
        </div>

      </section>

      {/* Top Doctors Section */}
      <section className="top-doctors" id="more-doctors">

        <div className="section-heading">
          <h2>{canBookAppointments ? 'Top Doctors to Book' : 'Meet Our Doctors'}</h2>
        </div>

        <div className="top-doctors-grid">

          {isLoading && <p>Loading doctors...</p>}

          {error && <p role="alert">{error}</p>}

          {!isLoading && !error && doctors.map((doctor) => (
            <div
              className={`top-doctor-card${canBookAppointments ? ' is-interactive' : ''}`}
              key={doctor._id}
              onClick={canBookAppointments
                ? () => navigate(`/appointment/${doctor._id}`)
                : undefined}
            >
              <img
                className="top-doctor-image"
                src={doctorImages[doctor.image] || doctor.image}
                alt={doctor.name}
              />

              <div className="top-doctor-info">

                <p className="doctor-status">
                  <span></span>
                  {canBookAppointments ? 'View Profile' : 'Our Specialist'}
                </p>

                <h3>{doctor.name}</h3>

                {(() => {
                  const summary = ratingsByDoctor.get(doctor._id)
                  const rating = summary ? summary.rating : 0
                  const formattedRating = Number.isInteger(rating)
                    ? String(rating)
                    : rating.toFixed(1)
                  const roundedRating = Math.round(rating * 2) / 2
                  const ratingLabel = ratingsError
                    ? 'Ratings unavailable'
                    : summary
                      ? `${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`
                      : 'No reviews yet'

                  return (
                    <div
                      className="top-doctor-review-summary"
                      role="img"
                      aria-label={ratingsError
                        ? `${doctor.name}: ratings unavailable`
                        : summary
                          ? `${doctor.name}: ${formattedRating} out of 5 from ${ratingLabel}`
                          : `${doctor.name}: 0 out of 5, no reviews yet`}
                    >
                      {summary && (
                        <span className="doctor-rating-stars" aria-hidden="true">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <span
                              className={
                                roundedRating >= star
                                  ? 'is-filled'
                                  : roundedRating >= star - 0.5
                                    ? 'is-half'
                                    : 'is-empty'
                              }
                              key={star}
                            >
                              ★
                            </span>
                          ))}
                        </span>
                      )}
                      <strong>{ratingsError ? '—' : `${formattedRating}/5`}</strong>
                      <small>{ratingsError ? ratingLabel : summary ? ratingLabel : '0 reviews'}</small>
                    </div>
                  )
                })()}

                <p className="doctor-speciality">
                  {doctor.speciality}
                </p>

                <p className="doctor-division">
                  {doctor.division} Division
                </p>

                {canBookAppointments && (
                  <button
                    type="button"
                    className="top-doctor-book-button"
                    onClick={(event) => {
                      event.stopPropagation()
                      navigate(`/appointment/${doctor._id}`)
                    }}
                  >
                    Book Appointment
                  </button>
                )}

              </div>
            </div>
          ))}

        </div>

        <button
          className="more-doctors-button"
          onClick={() => navigate('/doctors')}
        >
          More Doctors
        </button>

      </section>

      {/* Doctor Image + Patient Review Section */}
      <section className="appointment-review-layout">

        <div className="review-doctor-image">
          <img
            src={assets.appointment_img}
            alt="MedD Doctor"
          />
        </div>

        <div className="patient-review">

          <div className="section-heading">
            <h2>Share Your Experience</h2>

            <p>
              Your feedback helps us improve the MedD healthcare experience.
            </p>
          </div>

          <form
            className="review-form"
            onSubmit={handleReviewSubmit}
          >

            <div className="review-input-row">

              <div className="review-field">
                <label htmlFor="review-name">
                  Your Name
                </label>

                <input
                  id="review-name"
                  type="text"
                  placeholder="Enter your name"
                  value={review.name || user?.name || ''}
                  onChange={(e) =>
                    setReview({
                      ...review,
                      name: e.target.value
                    })
                  }
                  required
                />
              </div>

              <div className="review-field">
                <label htmlFor="review-doctor">Choose a doctor to review</label>
                <select
                  id="review-doctor"
                  value={review.doctorId}
                  onChange={(e) =>
                    setReview({
                      ...review,
                      doctorId: e.target.value,
                    })
                  }
                  required
                  disabled={isLoading || doctors.length === 0}
                >
                  <option value="">
                    {isLoading ? 'Loading doctors...' : 'Select a doctor'}
                  </option>
                  {doctors.map((doctor) => (
                    <option value={doctor._id} key={doctor._id}>
                      {doctor.name} — {doctor.speciality}
                    </option>
                  ))}
                </select>
              </div>

              <div className="review-field">
                <label htmlFor="review-email">
                  Email Address
                </label>

                <input
                  id="review-email"
                  type="email"
                  placeholder="Enter your email"
                  value={review.email || user?.email || ''}
                  readOnly
                  onChange={(e) =>
                    setReview({
                      ...review,
                      email: e.target.value
                    })
                  }
                  required
                />
              </div>

            </div>

            <div className="review-field">

              <label>Your Rating</label>

              <div className="rating-select">

                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    type="button"
                    key={star}
                    className={
                      star <= review.rating
                        ? 'star active'
                        : 'star'
                    }
                    onClick={() =>
                      setReview({
                        ...review,
                        rating: star
                      })
                    }
                    aria-label={`Rate ${star} out of 5`}
                  >
                    ★
                  </button>
                ))}

                <span>
                  {review.rating} out of 5
                </span>

              </div>

            </div>

            <div className="review-field">

              <label htmlFor="review-message">
                Your Review
              </label>

              <textarea
                id="review-message"
                rows="5"
                placeholder="Write your experience with MedD..."
                value={review.message}
                onChange={(e) =>
                  setReview({
                    ...review,
                    message: e.target.value
                  })
                }
                required
              />

            </div>

            <button
              className="review-submit"
              type="submit"
            >
              Submit Review
            </button>

            <p className="review-note">
            Your review and rating will appear on the selected doctor's profile.
            </p>
            {reviewMessage && (
              <p className="review-status" role="status">
                {reviewMessage}
              </p>
            )}

          </form>

        </div>

      </section>

      <section className="home-features" aria-label="Why choose MedD">
        {featureItems.map((item) => (
          <article className="home-feature" key={item.title}>
            <span className="home-feature-icon">
              <HealthcareIcon name={item.icon} />
            </span>
            <div>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
            </div>
          </article>
        ))}
      </section>

      {/* Footer */}
      <footer className="home-footer">
        <div className="footer-bottom">
          <p>
            Copyright © 2026 MedD. All Rights Reserved.
          </p>
        </div>

      </footer>

    </div>
  )
}

export default Home
