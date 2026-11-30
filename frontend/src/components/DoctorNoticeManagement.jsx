import { useEffect, useState } from 'react'
import {
  createDoctorNotice,
  deleteDoctorNotice,
  fetchDoctorNotices,
  publishDoctorNotice,
  unpublishDoctorNotice,
  updateDoctorNotice,
} from '../services/doctorNoticeApi'
import './DoctorNoticeManagement.css'

const emptyForm = {
  doctorId: '',
  title: '',
  reason: '',
  returnDate: '',
}

const DoctorNoticeManagement = ({ doctors }) => {
  const [notices, setNotices] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [editingNoticeId, setEditingNoticeId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    fetchDoctorNotices()
      .then(setNotices)
      .catch((requestError) => {
        setError(requestError.response?.data?.message || 'Unable to load doctor notices.')
      })
      .finally(() => setLoading(false))
  }, [])

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
  }

  const resetForm = () => {
    setForm(emptyForm)
    setEditingNoticeId('')
  }

  const saveNotice = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setSaving(true)

    try {
      if (editingNoticeId) {
        const updated = await updateDoctorNotice(editingNoticeId, form)
        setNotices((current) =>
          current.map((notice) => notice._id === updated._id ? updated : notice),
        )
        setMessage('Doctor notice updated.')
      } else {
        const created = await createDoctorNotice({ ...form, published: true })
        setNotices((current) => [created, ...current])
        setMessage('Doctor notice published.')
      }
      resetForm()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save doctor notice.')
    } finally {
      setSaving(false)
    }
  }

  const editNotice = (notice) => {
    setForm({
      doctorId: notice.doctorId,
      title: notice.title,
      reason: notice.reason,
      returnDate: notice.returnDate,
    })
    setEditingNoticeId(notice._id)
    setError('')
    setMessage('')
  }

  const changePublication = async (notice, publish) => {
    setError('')
    setMessage('')
    try {
      const updated = publish
        ? await publishDoctorNotice(notice._id)
        : await unpublishDoctorNotice(notice._id)
      setNotices((current) =>
        current.map((item) => item._id === updated._id ? updated : item),
      )
      setMessage(publish ? 'Doctor notice published.' : 'Doctor notice unpublished.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to change notice publication.')
    }
  }

  const removeNotice = async (notice) => {
    if (!window.confirm(`Delete the notice for ${notice.title}?`)) return

    setError('')
    setMessage('')
    try {
      await deleteDoctorNotice(notice._id)
      setNotices((current) => current.filter((item) => item._id !== notice._id))
      if (editingNoticeId === notice._id) resetForm()
      setMessage('Doctor notice deleted.')
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to delete doctor notice.')
    }
  }

  const doctorName = (doctorId) =>
    doctors.find((doctor) => doctor._id === doctorId)?.name || doctorId

  return (
    <section className="dashboard-section doctor-notice-management">
      <div className="doctor-notice-management-heading">
        <div>
          <h2>Doctor Notice Management</h2>
          <p>Publish and manage patient-facing notices for existing doctor profiles.</p>
        </div>
      </div>

      {error && <p className="doctor-notice-feedback error" role="alert">{error}</p>}
      {message && <p className="doctor-notice-feedback success" role="status">{message}</p>}

      <form className="doctor-notice-form" onSubmit={saveNotice}>
        <label>
          Doctor
          <select
            required
            value={form.doctorId}
            disabled={Boolean(editingNoticeId)}
            onChange={(event) => updateForm('doctorId', event.target.value)}
          >
            <option value="">Select a doctor</option>
            {doctors.map((doctor) => {
              const hasNotice = notices.some(
                (notice) => notice.doctorId === doctor._id &&
                  notice._id !== editingNoticeId,
              )
              return (
                <option key={doctor._id} value={doctor._id} disabled={hasNotice}>
                  {doctor.name}{hasNotice ? ' — notice exists' : ''}
                </option>
              )
            })}
          </select>
        </label>
        <label>
          Notice title
          <input
            required
            maxLength="120"
            value={form.title}
            onChange={(event) => updateForm('title', event.target.value)}
          />
        </label>
        <label className="doctor-notice-reason-field">
          Reason for unavailability
          <textarea
            required
            maxLength="500"
            rows="3"
            value={form.reason}
            onChange={(event) => updateForm('reason', event.target.value)}
          />
        </label>
        <label>
          Expected return date
          <input
            required
            type="date"
            value={form.returnDate}
            onChange={(event) => updateForm('returnDate', event.target.value)}
          />
        </label>
        <div className="doctor-notice-form-actions">
          <button type="submit" disabled={saving}>
            {saving
              ? 'Saving...'
              : editingNoticeId
                ? 'Save Changes'
                : 'Publish Notice'}
          </button>
          {editingNoticeId && (
            <button type="button" className="secondary" onClick={resetForm}>
              Cancel Edit
            </button>
          )}
        </div>
      </form>

      <div className="doctor-notice-list" aria-live="polite">
        {loading ? (
          <p>Loading notices...</p>
        ) : notices.length === 0 ? (
          <p>No doctor notices have been created.</p>
        ) : (
          notices.map((notice) => (
            <article className="doctor-notice-row" key={notice._id}>
              <div className="doctor-notice-row-details">
                <div>
                  <strong>{doctorName(notice.doctorId)}</strong>
                  <span className={`doctor-notice-status ${notice.published ? 'published' : 'draft'}`}>
                    {notice.published ? 'Published' : 'Unpublished'}
                  </span>
                </div>
                <strong>{notice.title}</strong>
                <span>{notice.reason} · Expected return {notice.returnDate}</span>
              </div>
              <div className="doctor-notice-row-actions">
                <button type="button" className="secondary" onClick={() => editNotice(notice)}>
                  Edit
                </button>
                {notice.published ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => changePublication(notice, false)}
                  >
                    Unpublish
                  </button>
                ) : (
                  <button type="button" onClick={() => changePublication(notice, true)}>
                    Publish
                  </button>
                )}
                <button
                  type="button"
                  className="danger"
                  onClick={() => removeNotice(notice)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  )
}

export default DoctorNoticeManagement
