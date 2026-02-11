/**
 * Rules Controller
 * Handles HTTP requests for rules
 */

const asyncHandler = require('../../utils/asyncHandler');
const ruleRepository = require('../../repositories/rule.repository');
const ruleEngine = require('../../core/ruleEngine');
const { NotFoundError } = require('../../utils/errors');

/**
 * Get all rules
 * GET /api/rules
 */
exports.getAll = asyncHandler(async (req, res) => {
  const includeInactive = req.query.includeInactive === 'true';
  const rules = await ruleRepository.findAll({ includeInactive });

  res.json({
    success: true,
    data: rules,
    count: rules.length,
  });
});

/**
 * Get rule by ID
 * GET /api/rules/:id
 */
exports.getById = asyncHandler(async (req, res) => {
  const rule = await ruleRepository.findById(req.params.id);

  if (!rule) {
    throw new NotFoundError(`Rule with ID ${req.params.id} not found`);
  }

  res.json({
    success: true,
    data: rule,
  });
});

/**
 * Create new rule
 * POST /api/rules
 */
exports.create = asyncHandler(async (req, res) => {
  const rule = await ruleRepository.create(req.body);

  // Sync with Rule Engine (schedules triggers if needed)
  await ruleEngine.addOrUpdateRule(rule.id);

  res.status(201).json({
    success: true,
    data: rule,
    message: 'Rule created successfully',
  });
});

/**
 * Update rule
 * PUT /api/rules/:id
 */
exports.update = asyncHandler(async (req, res) => {
  const rule = await ruleRepository.update(req.params.id, req.body);

  if (!rule) {
    throw new NotFoundError(`Rule with ID ${req.params.id} not found`);
  }

  // Sync with Rule Engine (reschedules triggers if needed)
  await ruleEngine.addOrUpdateRule(rule.id);

  res.json({
    success: true,
    data: rule,
    message: 'Rule updated successfully',
  });
});

/**
 * Delete rule
 * DELETE /api/rules/:id
 */
exports.delete = asyncHandler(async (req, res) => {
  const ruleId = req.params.id;
  const rule = await ruleRepository.delete(ruleId);

  if (!rule) {
    throw new NotFoundError(`Rule with ID ${ruleId} not found`);
  }

  // Remove from Rule Engine (unschedules triggers)
  await ruleEngine.removeRule(ruleId);

  res.status(204).send();
});

/**
 * Toggle rule enabled/disabled
 * PATCH /api/rules/:id/toggle
 */
exports.toggle = asyncHandler(async (req, res) => {
  const rule = await ruleRepository.toggleEnabled(req.params.id);

  if (!rule) {
    throw new NotFoundError(`Rule with ID ${req.params.id} not found`);
  }

  // Sync with Rule Engine (schedules/unschedules based on active status)
  await ruleEngine.addOrUpdateRule(rule.id);

  res.json({
    success: true,
    data: rule,
    message: `Rule ${rule.isActive ? 'enabled' : 'disabled'} successfully`,
  });
});
