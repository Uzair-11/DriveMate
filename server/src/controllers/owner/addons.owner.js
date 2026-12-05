const crypto = require('crypto');
const {
  PackageGearAddOn,
  PackageBookingAddOn,
  BranchAddOnStock,
  Branch,
  PricingAuditLog
} = require('../../models');
const { recordPricingAudit } = require('../../services/addon-inventory.service');

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

exports.getAddOns = async (req, res) => {
  try {
    const [addons, bookingAddOns, stockRows, branches, auditLogs] = await Promise.all([
      PackageGearAddOn.find().sort({ sort_order: 1, created_at: -1 }).lean(),
      PackageBookingAddOn.find().lean(),
      typeof BranchAddOnStock.find === 'function' ? BranchAddOnStock.find().lean().catch(() => []) : [],
      typeof Branch.find === 'function' ? Branch.find().sort({ city: 1, branch_name: 1 }).lean().catch(() => []) : [],
      typeof PricingAuditLog.find === 'function'
        ? PricingAuditLog.find({ entity_type: { $in: ['addon', 'branch_addon_stock'] } }).sort({ changed_at: -1 }).limit(40).lean().catch(() => [])
        : []
    ]);

    const enriched = addons.map(addon => {
      const uses = bookingAddOns.filter(b => b.add_on_id === addon.id);
      const totalUnitsRented = uses.reduce((acc, u) => acc + (u.quantity || 1), 0);
      const totalRevenue = uses.reduce((acc, u) => {
        if (u.line_total !== undefined && u.line_total !== null && u.line_total > 0) {
          return acc + Number(u.line_total);
        }
        const unitRate = u.unit_price_snapshot !== null && u.unit_price_snapshot !== undefined
          ? Number(u.unit_price_snapshot)
          : (Number(u.unit_price) || Number(addon.daily_rental_rate) || 0);
        return acc + (unitRate * (u.quantity || 1));
      }, 0);

      const branchStocks = (branches || []).map(br => {
        const stockDoc = (stockRows || []).find(s => s.addon_id === addon.id && s.branch_id === br.id);
        return {
          branch_id: br.id,
          branch_name: br.branch_name,
          branch_code: br.branch_code,
          city: br.city,
          is_active: br.is_active !== false,
          total_quantity: stockDoc ? Number(stockDoc.total_quantity) || 0 : 0
        };
      });

      return {
        ...addon,
        name: addon.item_name,
        icon: addon.icon_name || '⛺',
        price: addon.daily_rental_rate,
        pricing_type: addon.pricing_type || 'per_day',
        max_quantity_per_booking: addon.max_quantity_per_booking || 5,
        applicable_vehicle_types: addon.applicable_vehicle_types || [],
        is_active: addon.is_available !== false,
        sort_order: addon.sort_order || 0,
        branch_stocks: branchStocks,
        total_fleet_stock: branchStocks.reduce((acc, bs) => acc + bs.total_quantity, 0),
        times_booked: uses.length,
        total_units_rented: totalUnitsRented,
        total_revenue_generated: totalRevenue
      };
    });

    return res.status(200).json({
      success: true,
      count: enriched.length,
      addons: enriched,
      audit_logs: auditLogs || []
    });
  } catch (error) {
    console.error('[OwnerController] getAddOns error:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch add-ons.' });
  }
};

exports.createAddOn = async (req, res) => {
  try {
    const rawName = req.body.item_name ?? req.body.name;
    const rawPrice = req.body.daily_rental_rate ?? req.body.price;
    const rawIcon = req.body.icon_name ?? req.body.icon;
    const rawActive = req.body.is_available ?? req.body.is_active;
    const {
      category,
      description,
      short_description,
      image_url,
      low_stock_threshold,
      pricing_type = 'per_day',
      max_quantity_per_booking = 5,
      applicable_vehicle_types = [],
      sort_order
    } = req.body;

    if (!rawName || !String(rawName).trim()) {
      return res.status(400).json({ success: false, message: 'Add-on item name is required.' });
    }
    const cleanName = String(rawName).trim();
    const numericPrice = Number(rawPrice);
    if (rawPrice === undefined || isNaN(numericPrice) || numericPrice < 0) {
      return res.status(400).json({ success: false, message: 'Valid rental price (>= 0) is required.' });
    }
    if (!['per_day', 'flat'].includes(pricing_type)) {
      return res.status(400).json({ success: false, message: 'pricing_type must be per_day or flat.' });
    }
    const maxQty = parseInt(max_quantity_per_booking, 10) || 1;
    if (maxQty < 1) {
      return res.status(400).json({ success: false, message: 'max_quantity_per_booking must be at least 1.' });
    }

    const existing = await PackageGearAddOn.findOne({ item_name: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') });
    if (existing) {
      return res.status(409).json({ success: false, message: `An add-on named '${cleanName}' already exists.` });
    }

    const existingCount = await PackageGearAddOn.countDocuments();
    const newAddon = await PackageGearAddOn.create({
      id: crypto.randomUUID(),
      item_name: cleanName,
      category: category || 'outdoor',
      daily_rental_rate: numericPrice,
      description: description ? String(description).trim() : '',
      short_description: short_description ? String(short_description).trim() : '',
      image_url: image_url ? String(image_url).trim() : null,
      low_stock_threshold: low_stock_threshold !== undefined ? Math.max(0, parseInt(low_stock_threshold, 10) || 0) : 2,
      icon_name: rawIcon ? String(rawIcon).trim() : '⛺',
      is_available: rawActive !== undefined ? Boolean(rawActive) : true,
      pricing_type,
      max_quantity_per_booking: maxQty,
      applicable_vehicle_types: Array.isArray(applicable_vehicle_types) ? applicable_vehicle_types.filter(Boolean) : [],
      sort_order: sort_order !== undefined ? Number(sort_order) : existingCount + 1
    });

    await recordPricingAudit({
      entityType: 'addon',
      entityId: newAddon.id,
      action: 'create',
      user: req.user,
      fieldChanged: 'daily_rental_rate',
      oldValue: null,
      newValue: newAddon.daily_rental_rate
    });

    return res.status(201).json({
      success: true,
      message: `Add-on '${newAddon.item_name}' created successfully.`,
      addon: newAddon
    });
  } catch (error) {
    console.error('[OwnerController] createAddOn error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create add-on.' });
  }
};

exports.updateAddOn = async (req, res) => {
  try {
    const { id } = req.params;
    const rawName = req.body.item_name ?? req.body.name;
    const rawPrice = req.body.daily_rental_rate ?? req.body.price;
    const rawIcon = req.body.icon_name ?? req.body.icon;
    const rawActive = req.body.is_available ?? req.body.is_active;
    const {
      category,
      description,
      short_description,
      image_url,
      low_stock_threshold,
      pricing_type,
      max_quantity_per_booking,
      applicable_vehicle_types,
      sort_order
    } = req.body;

    const addon = await PackageGearAddOn.findOne({ id });
    if (!addon) {
      return res.status(404).json({ success: false, message: 'Add-on not found.' });
    }

    if (rawPrice !== undefined && (isNaN(Number(rawPrice)) || Number(rawPrice) < 0)) {
      return res.status(400).json({ success: false, message: 'Valid rental price (>= 0) is required.' });
    }
    if (pricing_type !== undefined && !['per_day', 'flat'].includes(pricing_type)) {
      return res.status(400).json({ success: false, message: 'pricing_type must be per_day or flat.' });
    }

    const oldPrice = addon.daily_rental_rate;
    const oldPricingType = addon.pricing_type || 'per_day';
    const oldActive = addon.is_available;

    if (rawName !== undefined) {
      const cleanName = String(rawName).trim();
      if (!cleanName) {
        return res.status(400).json({ success: false, message: 'Add-on item name is required.' });
      }
      if (cleanName.toLowerCase() !== addon.item_name.toLowerCase()) {
        const duplicate = await PackageGearAddOn.findOne({ item_name: new RegExp(`^${escapeRegex(cleanName)}$`, 'i'), id: { $ne: id } });
        if (duplicate) {
          return res.status(409).json({ success: false, message: `An add-on named '${cleanName}' already exists.` });
        }
        addon.item_name = cleanName;
      }
    }

    if (category) addon.category = category;
    if (rawPrice !== undefined) addon.daily_rental_rate = Number(rawPrice);
    if (description !== undefined) addon.description = description ? String(description).trim() : '';
    if (short_description !== undefined) addon.short_description = short_description ? String(short_description).trim() : '';
    if (image_url !== undefined) addon.image_url = image_url ? String(image_url).trim() : null;
    if (low_stock_threshold !== undefined) addon.low_stock_threshold = Math.max(0, parseInt(low_stock_threshold, 10) || 0);
    if (rawIcon !== undefined) addon.icon_name = rawIcon ? String(rawIcon).trim() : '⛺';
    if (rawActive !== undefined) addon.is_available = Boolean(rawActive);
    if (pricing_type !== undefined) addon.pricing_type = pricing_type;
    if (max_quantity_per_booking !== undefined) addon.max_quantity_per_booking = Math.max(1, parseInt(max_quantity_per_booking, 10) || 1);
    if (applicable_vehicle_types !== undefined) addon.applicable_vehicle_types = Array.isArray(applicable_vehicle_types) ? applicable_vehicle_types.filter(Boolean) : [];
    if (sort_order !== undefined) addon.sort_order = Number(sort_order);

    await addon.save();

    if (oldPrice !== addon.daily_rental_rate) {
      await recordPricingAudit({
        entityType: 'addon',
        entityId: addon.id,
        action: 'update_price',
        user: req.user,
        fieldChanged: 'daily_rental_rate',
        oldValue: oldPrice,
        newValue: addon.daily_rental_rate
      });
    }
    if (oldPricingType !== addon.pricing_type) {
      await recordPricingAudit({
        entityType: 'addon',
        entityId: addon.id,
        action: 'update',
        user: req.user,
        fieldChanged: 'pricing_type',
        oldValue: oldPricingType,
        newValue: addon.pricing_type
      });
    }
    if (oldActive !== addon.is_available) {
      await recordPricingAudit({
        entityType: 'addon',
        entityId: addon.id,
        action: 'toggle_active',
        user: req.user,
        fieldChanged: 'is_available',
        oldValue: oldActive,
        newValue: addon.is_available
      });
    }

    return res.status(200).json({
      success: true,
      message: `Add-on '${addon.item_name}' updated successfully.`,
      addon
    });
  } catch (error) {
    console.error('[OwnerController] updateAddOn error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update add-on.' });
  }
};

exports.updateAddOnStock = async (req, res) => {
  try {
    const { id, branch_id } = req.params;
    const rawQty = req.body.total_quantity ?? req.body.quantity;
    const numericQty = Number(rawQty);

    if (rawQty === undefined || isNaN(numericQty) || numericQty < 0 || !Number.isInteger(numericQty)) {
      return res.status(400).json({ success: false, message: 'Stock quantity must be a non-negative whole integer (>= 0).' });
    }

    const [addon, branch] = await Promise.all([
      PackageGearAddOn.findOne({ id }),
      Branch.findOne({ id: branch_id })
    ]);

    if (!addon) {
      return res.status(404).json({ success: false, message: 'Add-on not found.' });
    }
    if (!branch) {
      return res.status(404).json({ success: false, message: 'Target branch hub not found.' });
    }

    const existing = await BranchAddOnStock.findOne({ branch_id, addon_id: id });
    const oldQty = existing ? Number(existing.total_quantity) || 0 : 0;

    const updatedStock = await BranchAddOnStock.findOneAndUpdate(
      { branch_id, addon_id: id },
      { $set: { total_quantity: numericQty }, $setOnInsert: { id: crypto.randomUUID(), branch_id, addon_id: id } },
      { upsert: true, new: true }
    );

    await recordPricingAudit({
      entityType: 'branch_addon_stock',
      entityId: id,
      branchId: branch_id,
      action: 'update_stock',
      user: req.user,
      fieldChanged: 'total_quantity',
      oldValue: oldQty,
      newValue: numericQty
    });

    return res.status(200).json({
      success: true,
      message: `Stock for '${addon.item_name}' at ${branch.branch_name} set to ${numericQty}.`,
      stock: updatedStock
    });
  } catch (error) {
    console.error('[OwnerController] updateAddOnStock error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update add-on stock.' });
  }
};

exports.reorderAddOns = async (req, res) => {
  try {
    const orderedIds = Array.isArray(req.body.ordered_ids) ? req.body.ordered_ids : [];
    for (let idx = 0; idx < orderedIds.length; idx++) {
      await PackageGearAddOn.updateOne({ id: orderedIds[idx] }, { $set: { sort_order: idx + 1 } });
    }
    return res.status(200).json({ success: true, message: 'Add-ons display order updated.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to reorder add-ons.' });
  }
};

exports.toggleAddOnStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const rawActive = req.body.is_available ?? req.body.is_active;

    const addon = await PackageGearAddOn.findOne({ id });
    if (!addon) {
      return res.status(404).json({ success: false, message: 'Add-on not found.' });
    }

    const oldVal = addon.is_available;
    addon.is_available = rawActive !== undefined ? Boolean(rawActive) : !addon.is_available;
    await addon.save();

    await recordPricingAudit({
      entityType: 'addon',
      entityId: addon.id,
      action: 'toggle_active',
      user: req.user,
      fieldChanged: 'is_available',
      oldValue: oldVal,
      newValue: addon.is_available
    });

    return res.status(200).json({
      success: true,
      message: `Add-on '${addon.item_name}' is now ${addon.is_available ? 'Available' : 'Unavailable'}.`,
      addon
    });
  } catch (error) {
    console.error('[OwnerController] toggleAddOnStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update add-on status.' });
  }
};

exports.deleteAddOn = async (req, res) => {
  try {
    const { id } = req.params;
    const addon = await PackageGearAddOn.findOne({ id });
    if (!addon) {
      return res.status(404).json({ success: false, message: 'Add-on not found.' });
    }

    const activeUsage = await PackageBookingAddOn.findOne({ add_on_id: id });
    if (activeUsage) {
      addon.is_available = false;
      await addon.save();
      await recordPricingAudit({
        entityType: 'addon',
        entityId: addon.id,
        action: 'soft_delete',
        user: req.user,
        fieldChanged: 'is_available',
        oldValue: true,
        newValue: false
      });
      return res.status(200).json({
        success: true,
        soft_deleted: true,
        message: `'${addon.item_name}' has historical bookings, so it was soft-deactivated instead of deleted to preserve past invoices.`
      });
    }

    await PackageGearAddOn.deleteOne({ id });
    await BranchAddOnStock.deleteMany({ addon_id: id }).catch(() => {});
    return res.status(200).json({ success: true, message: `Add-on '${addon.item_name}' deleted successfully.` });
  } catch (error) {
    console.error('[OwnerController] deleteAddOn error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete add-on.' });
  }
};
