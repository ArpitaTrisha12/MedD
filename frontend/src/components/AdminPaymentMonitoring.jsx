import { useEffect, useState } from 'react'
import { fetchAdminPayments } from '../services/paymentApi'
import './AdminPaymentMonitoring.css'

const formatMethod = (payment) => {
  if (payment.method === 'card') {
    return `${payment.cardBrand === 'mastercard' ? 'Mastercard' : 'Visa'} card`
  }
  return payment.method === 'bkash' ? 'bKash' : 'Nagad'
}

const AdminPaymentMonitoring = () => {
  const [payments, setPayments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetchAdminPayments(controller.signal)
      .then(setPayments)
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setError(
            requestError.response?.data?.message ||
            'Unable to load payment monitoring data.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [])

  return (
    <section className="admin-payment-monitoring" aria-labelledby="admin-payment-title">
      <div className="admin-payment-heading">
        <div>
          <span>TRANSACTION OVERSIGHT</span>
          <h2 id="admin-payment-title">Payment monitoring</h2>
        </div>
        <strong>{payments.length} records</strong>
      </div>

      <p className="admin-payment-demo-note">
        New transactions are demo-only. No external gateway or real payment is involved.
      </p>

      {loading && <p role="status">Loading payment records...</p>}
      {error && <p className="admin-payment-error" role="alert">{error}</p>}
      {!loading && !error && payments.length === 0 && (
        <p className="admin-payment-empty">No payment records yet.</p>
      )}

      {!loading && !error && payments.length > 0 && (
        <div className="admin-payment-list">
          {payments.map((payment) => (
            <article className="admin-payment-row" key={payment._id}>
              <div className="admin-payment-person">
                <strong>{payment.patient?.fullName || 'Patient unavailable'}</strong>
                <span>{payment.patient?.email || 'No email available'}</span>
              </div>
              <div className="admin-payment-appointment">
                <strong>{payment.appointment?.doctor?.name || 'Appointment unavailable'}</strong>
                <span>
                  {payment.appointment?.appointmentDate || 'No date'}
                  {payment.appointment?.appointmentTime
                    ? ` · ${payment.appointment.appointmentTime}`
                    : ''}
                </span>
              </div>
              <div className="admin-payment-amount">
                <strong>৳{payment.amount} {payment.currency}</strong>
                <span>
                  {formatMethod(payment)} · {payment.provider === 'demo' ? 'Demo mode' : 'Historical record'}
                </span>
              </div>
              <div className="admin-payment-reference">
                <span className={`admin-payment-status ${payment.status.toLowerCase()}`}>
                  {payment.status}
                </span>
                <small>{payment.merchantTransactionId}</small>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export default AdminPaymentMonitoring
