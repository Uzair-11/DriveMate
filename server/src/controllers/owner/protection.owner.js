const crypto = require('crypto');
const {
  ProtectionPlan,
  BookingProtection,
  PricingAuditLog,
  BillingSetting
} = require('../../models');
const { recordPricingAudit } = require('../../services/addon-inventory.service');

exports.getProtectionPlans = async (req, res) => {
  try {
    const [plans, bookingsProt, auditLogs] = await Promise.all([
      ProtectionPlan.find().sort({ is_default: -1, sort_order: 1, created_at: 1 }).lean(),
      typeof BookingProtection.find === 'function' ? BookingProtection.find().lean().catch(() => []) : [],
      typeof PricingAuditLog.find === 'function'
        ? PricingAuditLog.find({ entity_type: 'protection_plan' }).sort({ changed_at: -1 }).limit(30).lean().catch(() => [])
        : []
    ]);

    const enriched = (plans || []).map(p => {
      const uses = (bookingsProt || []).filter(bp => bp.plan_id === p.id);
      return {
        ...p,
        times_selected: uses.length,
        total_revenue_generated: uses.reduce((acc, u) => acc + (Number(u.line_total) || 0), 0)
      };
    });

    return res.status(200).json({
      success: true,
      count: enriched.length,
      plans: enriched,
      audit_logs: auditLogs || []
    });
  } catch (error) {
    console.error('[OwnerController] getProtectionPlans error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve protection plans.' });
  }
};

exports.createProtectionPlan = async (req, res) => {
  try {
    const {
      name,
      code,
      description,
      short_description,
      coverage_bullets,
      price_per_day,
      is_default,
      is_popular,
      is_active,
      sort_order
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Protection plan name is required.' });
    }
    const cleanName = String(name).trim();
    const numericPrice = price_per_day === undefined ? 0 : Number(price_per_day);
    if (isNaN(numericPrice) || numericPrice < 0) {
      return res.status(400).json({ success: false, message: 'Price per day must be a non-negative number (>= 0).' });
    }

    const dup = await ProtectionPlan.findOne({ name: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
    if (dup) {
      return res.status(409).json({ success: false, message: `Protection plan '${cleanName}' already exists.` });
    }

    const existingCount = await ProtectionPlan.countDocuments({ is_active: true });
    const makeDefault = Boolean(is_default) || existingCount === 0;
    const makeActive = makeDefault ? true : (is_active !== undefined ? Boolean(is_active) : true);

    if (makeDefault) {
      await ProtectionPlan.updateMany({ is_default: true }, { $set: { is_default: false } });
    }

    const cleanCode = code ? String(code).trim().toLowerCase() : undefined;
    const plan = await ProtectionPlan.create({
      id: crypto.randomUUID(),
      ...(cleanCode ? { code: cleanCode } : {}),
      name: cleanName,
      description: description ? String(description).trim() : '',
      short_description: short_description ? String(short_description).trim() : '',
      coverage_bullets: Array.isArray(coverage_bullets)
        ? coverage_bullets.map(b => String(b || '').trim()).filter(Boolean)
        : (typeof coverage_bullets === 'string'
          ? coverage_bullets.split(/\r?\n/).map(b => b.trim()).filter(Boolean)
          : []),
      price_per_day: numericPrice,
      is_default: makeDefault,
      is_popular: Boolean(is_popular),
      is_active: makeActive,
      sort_order: sort_order !== undefined ? Number(sort_order) : existingCount + 1
    });

    await recordPricingAudit({
      entityType: 'protection_plan',
      entityId: plan.id,
      action: 'create',
      user: req.user,
      fieldChanged: 'price_per_day',
      oldValue: null,
      newValue: plan.price_per_day
    });

    return res.status(201).json({
      success: true,
      message: `Protection plan '${plan.name}' created successfully.`,
      plan
    });
  } catch (error) {
    console.error('[OwnerController] createProtectionPlan error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create protection plan.' });
  }
};

exports.updateProtectionPlan = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      code,
      description,
      short_description,
      coverage_bullets,
      price_per_day,
      is_default,
      is_popular,
      is_active,
      sort_order,
      replacement_default_plan_id
    } = req.body;

    const plan = await ProtectionPlan.findOne({ id });
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Protection plan not found.' });
    }

    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (!cleanName) {
        return res.status(400).json({ success: false, message: 'Protection plan name is required.' });
      }
      if (cleanName.toLowerCase() !== plan.name.toLowerCase()) {
        const dup = await ProtectionPlan.findOne({
          name: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
          id: { $ne: id }
        });
        if (dup) {
          return res.status(409).json({ success: false, message: `Protection plan '${cleanName}' already exists.` });
        }
      }
    }

    if (price_per_day !== undefined) {
      const numericPrice = Number(price_per_day);
      if (isNaN(numericPrice) || numericPrice < 0) {
        return res.status(400).json({ success: false, message: 'Price per day must be >= 0.' });
      }
    }

    const nextIsActive = is_active !== undefined ? Boolean(is_active) : plan.is_active;
    const nextIsDefault = is_default !== undefined ? Boolean(is_default) : plan.is_default;

    // Invariant: cannot deactivate or unset the default plan without naming a new active default plan
    if (plan.is_default && (!nextIsActive || !nextIsDefault)) {
      if (!replacement_default_plan_id) {
        return res.status(400).json({
          success: false,
          message: 'Cannot deactivate or unset the default protection plan without naming a replacement default plan.'
        });
      }
      const replacement = await ProtectionPlan.findOne({ id: replacement_default_plan_id, is_active: true });
      if (!replacement || replacement.id === plan.id) {
        return res.status(400).json({
          success: false,
          message: 'Replacement default protection plan must be another active plan.'
        });
      }
      await ProtectionPlan.updateMany({ is_default: true }, { $set: { is_default: false } });
      await ProtectionPlan.findOneAndUpdate({ id: replacement.id }, { $set: { is_default: true, is_active: true } });
      await recordPricingAudit({
        entityType: 'protection_plan',
        entityId: replacement.id,
        action: 'set_default',
        user: req.user,
        fieldChanged: 'is_default',
        oldValue: false,
        newValue: true
      });
    } else if (!plan.is_default && nextIsDefault) {
      await ProtectionPlan.updateMany({ id: { $ne: plan.id }, is_default: true }, { $set: { is_default: false } });
    }

    const oldSnapshot = {
      name: plan.name,
      price_per_day: plan.price_per_day,
      is_active: plan.is_active,
      is_default: plan.is_default,
      is_popular: plan.is_popular,
      sort_order: plan.sort_order
    };

    if (name !== undefined) plan.name = String(name).trim();
    if (code !== undefined) plan.code = String(code).trim().toLowerCase();
    if (description !== undefined) plan.description = String(description || '').trim();
    if (short_description !== undefined) plan.short_description = String(short_description || '').trim();
    if (coverage_bullets !== undefined) {
      plan.coverage_bullets = Array.isArray(coverage_bullets)
        ? coverage_bullets.map(b => String(b || '').trim()).filter(Boolean)
        : (typeof coverage_bullets === 'string'
          ? coverage_bullets.split(/\r?\n/).map(b => b.trim()).filter(Boolean)
          : []);
    }
    if (price_per_day !== undefined) plan.price_per_day = Number(price_per_day);
    plan.is_active = nextIsDefault ? true : nextIsActive;
    plan.is_default = nextIsDefault;
    if (is_popular !== undefined) plan.is_popular = Boolean(is_popular);
    if (sort_order !== undefined) plan.sort_order = Number(sort_order);

    await plan.save();

    if (oldSnapshot.price_per_day !== plan.price_per_day) {
      await recordPricingAudit({
        entityType: 'protection_plan',
        entityId: plan.id,
        action: 'update_price',
        user: req.user,
        fieldChanged: 'price_per_day',
        oldValue: oldSnapshot.price_per_day,
        newValue: plan.price_per_day
      });
    }
    if (oldSnapshot.is_active !== plan.is_active) {
      await recordPricingAudit({
        entityType: 'protection_plan',
        entityId: plan.id,
        action: 'toggle_active',
        user: req.user,
        fieldChanged: 'is_active',
        oldValue: oldSnapshot.is_active,
        newValue: plan.is_active
      });
    }
    if (oldSnapshot.is_default !== plan.is_default) {
      await recordPricingAudit({
        entityType: 'protection_plan',
        entityId: plan.id,
        action: 'set_default',
        user: req.user,
        fieldChanged: 'is_default',
        oldValue: oldSnapshot.is_default,
        newValue: plan.is_default
      });
    }

    return res.status(200).json({
      success: true,
      message: `Protection plan '${plan.name}' updated successfully.`,
      plan
    });
  } catch (error) {
    console.error('[OwnerController] updateProtectionPlan error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update protection plan.' });
  }
};

exports.reorderProtectionPlans = async (req, res) => {
  try {
    const orderedIds = Array.isArray(req.body.ordered_ids) ? req.body.ordered_ids : [];
    for (let idx = 0; idx < orderedIds.length; idx++) {
      await ProtectionPlan.updateOne({ id: orderedIds[idx] }, { $set: { sort_order: idx + 1 } });
    }
    return res.status(200).json({ success: true, message: 'Protection plans order updated.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to reorder protection plans.' });
  }
};

exports.getPricingAuditLogs = async (req, res) => {
  try {
    const logs = await PricingAuditLog.find().sort({ changed_at: -1 }).limit(100).lean();
    return res.status(200).json({ success: true, count: logs.length, logs });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load pricing audit logs.' });
  }
};

exports.getBillingSettings = async (req, res) => {
  try {
    let setting = await BillingSetting.findOne({ id: 'global' }).lean();
    if (!setting) {
      setting = { id: 'global', grace_minutes: 60, updated_at: new Date() };
    }
    return res.status(200).json({ success: true, settings: setting });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load billing settings.' });
  }
};

exports.updateBillingSettings = async (req, res) => {
  try {
    const rawGrace = req.body.grace_minutes;
    const numericGrace = Number(rawGrace);
    if (rawGrace === undefined || !Number.isFinite(numericGrace) || numericGrace < 0 || numericGrace > 360) {
      return res.status(400).json({ success: false, message: 'grace_minutes must be between 0 and 360.' });
    }
    const cleanGrace = Math.round(numericGrace);
    const existing = await BillingSetting.findOne({ id: 'global' }).lean();
    const oldVal = existing ? Number(existing.grace_minutes ?? 60) : 60;

    const updated = await BillingSetting.findOneAndUpdate(
      { id: 'global' },
      { $set: { grace_minutes: cleanGrace, updated_by: req.user?.id || null, updated_at: new Date() } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();

    if (oldVal !== cleanGrace) {
      await recordPricingAudit({
        entityType: 'billing_setting',
        entityId: 'global',
        action: 'update_price',
        user: req.user,
        fieldChanged: 'grace_minutes',
        oldValue: oldVal,
        newValue: cleanGrace
      });
    }

    return res.status(200).json({
      success: true,
      message: `Billing grace period set to ${cleanGrace} minutes.`,
      settings: updated
    });
  } catch (error) {
    console.error('[OwnerController] updateBillingSettings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update billing settings.' });
  }
};
