const mongoose = require('mongoose');
const { Branch, Vehicle } = require('../models');

// 1. GET /api/branches - List all active branches
exports.getAllBranches = async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const branches = await Branch.find({ is_active: true }).lean();
      return res.status(200).json({ success: true, count: branches.length, data: branches });
    }
    return res.status(200).json({ success: true, count: 0, data: [] });
  } catch (error) {
    console.error('[BranchController] getAllBranches error:', error);
    return res.status(500).json({ success: false, message: 'Server error retrieving branches.' });
  }
};

// 2. GET /api/branches/:id - Get single branch with assigned physical vehicle inventory
exports.getBranchById = async (req, res) => {
  try {
    const { id } = req.params;
    if (mongoose.connection.readyState === 1) {
      const branch = await Branch.findOne({ id }).lean();
      if (!branch) {
        return res.status(404).json({ success: false, message: 'Branch not found.' });
      }

      const assignedVehicles = await Vehicle.find({ branch_id: branch.id })
        .populate({ path: 'model_id', model: 'VehicleModel' })
        .lean();

      return res.status(200).json({
        success: true,
        data: {
          ...branch,
          assigned_vehicles: assignedVehicles,
          available_vehicles_count: assignedVehicles.filter(v => v.operational_status === 'available').length
        }
      });
    }
    return res.status(404).json({ success: false, message: 'Branch not found.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving branch details.' });
  }
};
