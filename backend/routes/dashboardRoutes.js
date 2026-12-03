import { Router } from 'express'
import {
  getDashboard,
  getHomepageStats,
} from '../controllers/dashboardController.js'
import { requireAuth } from '../middleware/authMiddleware.js'

const router = Router()

router.get('/stats', getHomepageStats)
router.get('/', requireAuth, getDashboard)

export default router
