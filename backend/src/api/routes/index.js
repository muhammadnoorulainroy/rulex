/**
 * API Routes Aggregator
 */

const router = require('express').Router();

const rulesRoutes = require('./rules.routes');
const servicesRoutes = require('./services.routes');
const sensorsRoutes = require('./sensors.routes');
const weatherRoutes = require('./weather.routes');
const heatingRoutes = require('./heating.routes');

router.use('/rules', rulesRoutes);
router.use('/services', servicesRoutes);
router.use('/sensors', sensorsRoutes);
router.use('/weather', weatherRoutes);
router.use('/heating', heatingRoutes);

module.exports = router;
