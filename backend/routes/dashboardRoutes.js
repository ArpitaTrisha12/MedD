import { Router } from 'express'
import {
  getDoctorPatientRecord,
  getDashboard,
  getHomepageStats,
} from '../controllers/dashboardController.js'
import { requireAuth, requireRole } from '../middleware/authMiddleware.js'

const router = Router()

router.get('/stats', getHomepageStats)
router.get('/patients/:patientId', requireAuth, requireRole('Doctor'), getDoctorPatientRecord)
router.get('/', requireAuth, getDashboard)

export default router
