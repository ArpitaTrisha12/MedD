
import { useEffect, useRef, useState } from 'react'
import { assets, doctorImages } from '../assets/assets'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import useAuth from '../context/useAuth'
import { searchDoctors } from '../services/doctorApi'
import './Navbar.css'

const Navbar = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, status, logout } = useAuth()

  const [showMenu, setShowMenu] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchStatus, setSearchStatus] = useState('idle')
  const [searchError, setSearchError] = useState('')
  const searchInputRef = useRef(null)

  useEffect(() => {
    if (showSearch) searchInputRef.current?.focus()
  }, [showSearch])

  useEffect(() => {
    const query = searchQuery.trim()
    if (!showSearch || !user || query.length < 2) {
      return undefined
    }

    const controller = new AbortController()
    const timer = setTimeout(() => {
      setSearchStatus('loading')
      searchDoctors(query, controller.signal)
        .then((doctors) => {
          setSearchResults(doctors)
          setSearchStatus('success')
        })
        .catch((requestError) => {
          if (controller.signal.aborted) return
          setSearchStatus('error')
          setSearchError(
            requestError.response?.data?.message ||
            'Unable to search doctors. Please try again.',
          )
        })
    }, 250)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [searchQuery, showSearch, user])

  const closeSearch = () => {
    setShowSearch(false)
    setSearchQuery('')
    setSearchResults([])
    setSearchStatus('idle')
    setSearchError('')
  }

  const handleSearchQueryChange = (event) => {
    setSearchQuery(event.target.value)
    setSearchResults([])
    setSearchStatus('idle')
    setSearchError('')
  }

  const handleSearchKeyDown = (event) => {
    if (event.key === 'Escape') {
      closeSearch()
    }
  }

  const linkClass = ({ isActive }) =>
    isActive ? 'nav-link active' : 'nav-link'

  // About navigation
  const handleAboutClick = (e) => {
    e.preventDefault()
    setShowMenu(false)
    closeSearch()

    if (location.pathname === '/') {
      document.getElementById('more-doctors')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      })

      window.history.replaceState(null, '', '/#more-doctors')
    } else {
      navigate('/#more-doctors')
    }
  }

  // Contact navigation
  const handleContactClick = (e) => {
    e.preventDefault()
    setShowMenu(false)
    closeSearch()

    if (location.pathname === '/') {
      document.getElementById('contact-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'end'
      })

      window.history.replaceState(null, '', '/#contact-section')
    } else {
      navigate('/#contact-section')
    }
  }

  const handleLogout = async () => {
    setLogoutError('')

    try {
      await logout()
      setShowMenu(false)
      navigate('/login')
    } catch {
      setLogoutError('Unable to log out. Please try again.')
    }
  }

  return (
    <div className="navbar">

      <img
        className="logo"
        src={assets.logo}
        alt="MedD"
        onClick={() => {
          closeSearch()
          navigate('/')
        }}
      />

      <ul className="navbar-links">

        <li>
          <NavLink to="/" end className={linkClass} onClick={closeSearch}>
            HOME
          </NavLink>
        </li>

        <li>
          <NavLink to="/doctors" className={linkClass} onClick={closeSearch}>
            ALL DOCTORS
          </NavLink>
        </li>

        <li>
          <a
            href="/#more-doctors"
            className={
              location.pathname === '/' && location.hash === '#more-doctors'
                ? 'nav-link active'
                : 'nav-link'
            }
            onClick={handleAboutClick}
          >
            ABOUT
          </a>
        </li>

        <li>
          <a
            href="/#contact-section"
            className={
              location.pathname === '/' && location.hash === '#contact-section'
                ? 'nav-link active'
                : 'nav-link'
            }
            onClick={handleContactClick}
          >
            CONTACT
          </a>
        </li>

      </ul>

      {status === 'loading' ? null : (
        <div className="navbar-actions">
          {user ? (
            <>
              <button
                type="button"
                className={`navbar-search-button${showSearch ? ' active' : ''}`}
                aria-label={showSearch ? 'Close doctor search' : 'Search doctors'}
                aria-expanded={showSearch}
                aria-controls="navbar-doctor-search"
                onClick={() => {
                  if (showSearch) {
                    closeSearch()
                  } else {
                    setShowSearch(true)
                    setSearchQuery('')
                    setSearchResults([])
                    setSearchStatus('idle')
                    setSearchError('')
                  }
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="10.8" cy="10.8" r="6.8" />
                  <path d="m16 16 5 5" />
                </svg>
              </button>

              {showSearch && (
                <div className="navbar-search-panel" id="navbar-doctor-search">
                  <label htmlFor="doctor-search-input">Search doctors</label>
                  <div className="navbar-search-field">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="10.8" cy="10.8" r="6.8" />
                      <path d="m16 16 5 5" />
                    </svg>
                    <input
                      ref={searchInputRef}
                      id="doctor-search-input"
                      type="search"
                      value={searchQuery}
                      onChange={handleSearchQueryChange}
                      onKeyDown={handleSearchKeyDown}
                      placeholder="Name, speciality, or division"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="search-close-button"
                      aria-label="Close doctor search"
                      onClick={() => {
                        closeSearch()
                      }}
                    >
                      ×
                    </button>
                  </div>
                  <div className="navbar-search-results" aria-live="polite">
                    {searchQuery.trim().length < 2 && (
                      <p className="search-hint">Enter at least 2 characters to search.</p>
                    )}
                    {searchStatus === 'loading' && (
                      <p className="search-hint">Searching doctors...</p>
                    )}
                    {searchStatus === 'error' && (
                      <p className="search-error" role="alert">{searchError}</p>
                    )}
                    {searchStatus === 'success' && searchResults.length === 0 && (
                      <p className="search-hint">No matching doctors found.</p>
                    )}
                    {searchResults.map((doctor) => (
                      <button
                        type="button"
                        className="doctor-search-result"
                        key={doctor._id}
                        onClick={() => {
                          navigate(`/appointment/${doctor._id}`)
                          closeSearch()
                        }}
                      >
                        <img
                          src={doctorImages[doctor.image] || doctor.image}
                          alt=""
                        />
                        <span>
                          <strong>{doctor.name}</strong>
                          <small>{doctor.speciality} · {doctor.division}</small>
                        </span>
                        <span className="search-result-arrow" aria-hidden="true">→</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="navbar-profile">
                <button
                  type="button"
                  className="navbar-profile-trigger"
                  aria-expanded={showMenu}
                  aria-label="Open account menu"
                  onClick={() => setShowMenu(!showMenu)}
                >
                  <img
                    className="navbar-profile-image"
                    src={user?.image || assets.profile_pic}
                    alt=""
                  />
                  <span className="profile-arrow">▼</span>
                </button>

                {showMenu && (
                  <div className="profile-dropdown">
                    {logoutError && <p role="alert">{logoutError}</p>}
                    <p className="dropdown-user">
                      {user.name}
                      <small>{user.role}</small>
                    </p>
                    <hr />
                    <button onClick={() => {
                      navigate('/dashboard')
                      setShowMenu(false)
                    }}>
                      Dashboard
                    </button>
                    <button onClick={() => {
                      navigate('/my-profile')
                      setShowMenu(false)
                    }}>
                      My Profile
                    </button>
                    {user.role !== 'Admin' && (
                      <button onClick={() => {
                        navigate('/my-appointments')
                        setShowMenu(false)
                      }}>
                        My Appointments
                      </button>
                    )}
                    {user.role === 'Admin' && (
                      <>
                        <button onClick={() => {
                          navigate('/audit-history')
                          setShowMenu(false)
                        }}>
                          Audit History
                        </button>
                        <button onClick={() => {
                          navigate('/dashboard')
                          setShowMenu(false)
                        }}>
                          Doctor Management
                        </button>
                        <button onClick={() => {
                          navigate('/doctors')
                          setShowMenu(false)
                        }}>
                          Doctors List
                        </button>
                      </>
                    )}
                    <hr />
                    <button
                      className="logout-option"
                      onClick={handleLogout}
                    >
                      Logout
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <button
              type="button"
              className="create-account"
              onClick={() => navigate('/login')}
            >
              Create Account
            </button>
          )}
        </div>
      )}

    </div>
  )
}

export default Navbar
