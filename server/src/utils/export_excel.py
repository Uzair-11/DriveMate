import os
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

def build_excel():
    wb = openpyxl.Workbook()
    # Remove default sheet
    wb.remove(wb.active)

    # Styles
    header_fill = PatternFill(start_color="1E3F20", end_color="1E3F20", fill_type="solid") # Forest Green
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    title_font = Font(name="Calibri", size=15, bold=True, color="1E3F20")
    sub_font = Font(name="Calibri", size=10, italic=True, color="555555")
    regular_font = Font(name="Calibri", size=10, color="111827")
    bold_font = Font(name="Calibri", size=10, bold=True, color="111827")
    accent_green_font = Font(name="Calibri", size=10, bold=True, color="047857")
    accent_ochre_fill = PatternFill(start_color="F5EFEB", end_color="F5EFEB", fill_type="solid")
    alt_row_fill = PatternFill(start_color="F9FAFB", end_color="F9FAFB", fill_type="solid")

    thin_border_side = Side(border_style="thin", color="D1D5DB")
    cell_border = Border(left=thin_border_side, right=thin_border_side, top=thin_border_side, bottom=thin_border_side)

    # =========================================================================
    # SHEET 1: TRANSIT HUBS
    # =========================================================================
    ws1 = wb.create_sheet(title="Transit Hubs")
    ws1.views.sheetView[0].showGridLines = True

    # Title block
    ws1["A1"] = "DRIVEMATE INDIA — STRATEGIC EXPEDITION TRANSIT HUBS"
    ws1["A1"].font = title_font
    ws1["A2"] = "Active dispatch yards, key handover counters, and regional fleet service depots."
    ws1["A2"].font = sub_font

    headers1 = [
        "Hub Code", "Hub Name", "City", "State", "Country", 
        "Street Address", "Postal Code", "Contact Phone", 
        "Contact Email", "GPS Coordinates", "Status", "Vehicles in Yard"
    ]
    for col_idx, h in enumerate(headers1, 1):
        cell = ws1.cell(row=4, column=col_idx, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    hubs_data = [
        ["AHM-127", "Ahmedabad - Billionaire Street Hub", "Ahmedabad", "Gujarat", "India", "Billionaire Street, Opp. Iskcon Temple, SG Highway, Bodakdev", "380054", "+91 79 4001 1270", "ahmedabad.hub@drivemate.in", "23.0373° N, 72.5118° E", "Active", 3],
        ["MUM-BKC-01", "Mumbai - BKC Transit Hub", "Mumbai", "Maharashtra", "India", "G Block, BKC Boulevard & Terminal 2 Aerocity Parking", "400051", "+91 22 6120 4000", "mumbai.hub@drivemate.in", "19.0657° N, 72.8687° E", "Active", 3],
        ["PUN-BNR-01", "Pune - Baner Main Expedition Yard", "Pune", "Maharashtra", "India", "Baner Highstreet, Opp. Westend Business Hub, Baner", "411045", "+91 20 6710 2000", "pune.hub@drivemate.in", "18.5590° N, 73.7868° E", "Active", 3],
        ["DEL-001", "Delhi NCR - Aerocity Transit Hub", "New Delhi", "Delhi", "India", "Asset 8, Hospitality District, Aerocity, New Delhi", "110037", "+91 11 4980 1100", "delhi.hub@drivemate.in", "28.5503° N, 77.1215° E", "Active", 1],
        ["GOA-001", "Goa - Panjim Waterfront Hub", "Panjim", "Goa", "India", "Dayanand Bandodkar Marg, Near Casino Jetty, Panjim", "403001", "+91 832 2420 500", "goa.hub@drivemate.in", "15.4989° N, 73.8278° E", "Active", 1],
        ["MAN-001", "Manali - Himalayan Base Yard", "Manali", "Himachal Pradesh", "India", "Solang Valley Highway & Mall Road Junction, Manali", "175131", "+91 1902 250 100", "manali.hub@drivemate.in", "32.2396° N, 77.1887° E", "Active", 1],
        ["BLR-001", "Bengaluru - Indiranagar Hub", "Bengaluru", "Karnataka", "India", "100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru", "560038", "+91 80 4112 3000", "bengaluru.hub@drivemate.in", "12.9784° N, 77.6408° E", "Active", 1]
    ]

    for row_idx, r_data in enumerate(hubs_data, start=5):
        fill_to_use = alt_row_fill if row_idx % 2 == 0 else PatternFill(fill_type=None)
        for col_idx, val in enumerate(r_data, start=1):
            cell = ws1.cell(row=row_idx, column=col_idx, value=val)
            cell.font = bold_font if col_idx in [1, 2, 12] else regular_font
            cell.border = cell_border
            if fill_to_use.fill_type:
                cell.fill = fill_to_use
            if col_idx in [1, 7, 11, 12]:
                cell.alignment = Alignment(horizontal="center", vertical="center")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center")

    # =========================================================================
    # SHEET 2: VEHICLE MODELS
    # =========================================================================
    ws2 = wb.create_sheet(title="Vehicle Models")
    ws2.views.sheetView[0].showGridLines = True

    ws2["A1"] = "DRIVEMATE INDIA — AUTHORITATIVE VEHICLE FLEET SPECIFICATIONS"
    ws2["A1"].font = title_font
    ws2["A2"] = "Production vehicle models, technical performance metrics, seating configurations, and authoritative rental rates."
    ws2["A2"].font = sub_font

    headers2 = [
        "Brand", "Model Name", "Model Year", "Category", "Transmission",
        "Fuel Type", "Drivetrain", "Seats", "Luggage Capacity", "Engine / Battery",
        "Daily Rate (₹)", "Security Deposit (₹)", "Daily KM Quota", "Excess KM Fee (₹/km)",
        "Speed Governor (km/h)", "Fuel Policy"
    ]
    for col_idx, h in enumerate(headers2, 1):
        cell = ws2.cell(row=4, column=col_idx, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    models_data = [
        ["Toyota", "Fortuner Legender 4x4", 2025, "4x4 SUVs & Off-Roaders", "Automatic", "Diesel", "4WD / 4x4", 7, "7 Seater + 296L (Foldable 710L)", "2,755 cc (201 BHP, 500 Nm)", 6500, 15000, "300 km/day", 20, 120, "Same to Same"],
        ["Mahindra", "Thar Earth Edition AX (O) Hard Top", 2024, "4x4 SUVs & Off-Roaders", "Automatic", "Diesel", "4WD with Low Range", 4, "Foldable Rear (400L)", "2,184 cc mHawk (130 BHP)", 4500, 5000, "300 km/day", 16, 120, "Same to Same"],
        ["Land Rover", "Range Rover Velar Dynamic HSE", 2024, "Luxury & Executive SUVs", "Automatic", "Petrol", "Intelligent AWD", 5, "552 Liters Luxury Boot", "1,997 cc Turbo (246 BHP)", 25000, 50000, "250 km/day", 50, 120, "Same to Same"],
        ["Tata", "Nexon EV Fearless+ Long Range", 2024, "Electric Vehicles (EV)", "Automatic", "Electric", "FWD", 5, "350 Liters Boot", "40.5 kWh (465 km Range)", 3200, 5000, "300 km/day", 15, 120, "Same to Same"],
        ["Hyundai", "Creta SX (O) Turbo DCT", 2024, "Family MPVs & 7-Seaters", "Dual Clutch (DCT)", "Petrol", "FWD", 5, "433 Liters Boot", "1,482 cc Turbo (158 BHP)", 3500, 5000, "300 km/day", 15, 120, "Same to Same"],
        ["Royal Enfield", "Himalayan 450", 2024, "Adventure & Touring Bikes", "6-Speed Manual", "Petrol", "2WD", 2, "Pannier Mounts + Tail Rack", "452 cc Sherpa (40 BHP)", 1800, 3000, "300 km/day", 10, 110, "Same to Same"]
    ]

    for row_idx, r_data in enumerate(models_data, start=5):
        fill_to_use = alt_row_fill if row_idx % 2 == 0 else PatternFill(fill_type=None)
        for col_idx, val in enumerate(r_data, start=1):
            cell = ws2.cell(row=row_idx, column=col_idx, value=val)
            cell.font = bold_font if col_idx in [1, 2] else (accent_green_font if col_idx == 11 else regular_font)
            cell.border = cell_border
            if fill_to_use.fill_type:
                cell.fill = fill_to_use

            if col_idx in [11, 12]:
                cell.number_format = "₹#,##0"
                cell.alignment = Alignment(horizontal="right", vertical="center")
            elif col_idx in [3, 5, 6, 7, 8, 13, 14, 15, 16]:
                cell.alignment = Alignment(horizontal="center", vertical="center")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center")

    # =========================================================================
    # SHEET 3: PHYSICAL FLEET INVENTORY
    # =========================================================================
    ws3 = wb.create_sheet(title="Fleet Inventory")
    ws3.views.sheetView[0].showGridLines = True

    ws3["A1"] = "DRIVEMATE INDIA — LIVE PHYSICAL VEHICLE ASSETS & COMPLIANCE"
    ws3["A1"].font = title_font
    ws3["A2"] = "Individual vehicle assets, registration plates, yard allocation, compliance permits, and readiness."
    ws3["A2"].font = sub_font

    headers3 = [
        "Registration Plate", "Brand", "Model Name", "Stationed Transit Hub", "City",
        "Exterior Color", "Odometer (km)", "Fuel Level (%)", "Operational Status",
        "Insurance Policy No.", "Insurance Expiry", "Fitness Expiry", "Pollution (PUC) Expiry",
        "Permit Type", "VIN Number"
    ]
    for col_idx, h in enumerate(headers3, 1):
        cell = ws3.cell(row=4, column=col_idx, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    fleet_data = [
        ["GJ 01 FL 8800", "Toyota", "Fortuner Legender 4x4", "Ahmedabad - Billionaire Street Hub", "Ahmedabad", "Pearl White & Matte Black Roof", 18200, "100%", "Available", "HDFC-ERGO-GJ-880012", "2027-08-20", "2028-05-10", "2027-04-15", "AITP (All-India Tourist Permit)", "MBJ82FT40N90201"],
        ["GJ 01 DZ 4092", "Mahindra", "Thar Earth Edition AX (O) Hard Top", "Ahmedabad - Billionaire Street Hub", "Ahmedabad", "Desert Fury Satin", 12450, "100%", "Available", "ICICI-LOMBARD-GJ-4092", "2027-09-12", "2028-06-25", "2027-05-18", "AITP (All-India Tourist Permit)", "MA1TA2TH4RP90401"],
        ["GJ 01 EV 5100", "Tata", "Nexon EV Fearless+ Long Range", "Ahmedabad - Billionaire Street Hub", "Ahmedabad", "Pristine White Dual Tone", 9800, "100%", "Available", "TATA-AIG-EV-5100", "2027-07-30", "2028-08-15", "2027-06-20", "AITP (All-India Tourist Permit)", "MAT625EVN88102"],
        ["MH 01 DM 4403", "Mahindra", "Thar Earth Edition AX (O) Hard Top", "Mumbai - BKC Transit Hub", "Mumbai", "Napoli Black", 14200, "100%", "Available", "BAJAJ-ALLIANZ-MH-4403", "2027-10-15", "2028-09-01", "2027-07-22", "AITP (All-India Tourist Permit)", "MA1TA2TH4RP90403"],
        ["MH 02 EE 7788", "Toyota", "Fortuner Legender 4x4", "Mumbai - BKC Transit Hub", "Mumbai", "Phantom Black", 21300, "100%", "Available", "NEW-INDIA-MH-7788", "2027-11-20", "2028-10-10", "2027-08-14", "AITP (All-India Tourist Permit)", "MBJ82FT40N90204"],
        ["MH 01 RR 1001", "Land Rover", "Range Rover Velar Dynamic HSE", "Mumbai - BKC Transit Hub", "Mumbai", "Santorini Black", 8400, "100%", "Available", "TATA-AIG-LUX-1001", "2027-12-05", "2028-11-30", "2027-09-19", "AITP (All-India Tourist Permit)", "SALGA2BX8MA10011"],
        ["MH 12 DM 9901", "Toyota", "Fortuner Legender 4x4", "Pune - Baner Main Expedition Yard", "Pune", "Pearl White", 15100, "100%", "Available", "DIGIT-INS-PUN-9901", "2027-05-15", "2028-04-12", "2027-03-25", "AITP (All-India Tourist Permit)", "MBJ82FT40N90202"],
        ["MH 14 AB 7576", "Land Rover", "Range Rover Velar Dynamic HSE", "Pune - Baner Main Expedition Yard", "Pune", "Silicon Silver Metallic", 7200, "100%", "Available", "HDFC-ERGO-PUN-7576", "2027-06-30", "2028-05-20", "2027-04-18", "AITP (All-India Tourist Permit)", "SALGA2BX8MA10012"],
        ["MH 12 RE 4501", "Royal Enfield", "Himalayan 450", "Pune - Baner Main Expedition Yard", "Pune", "Kaza Brown", 6200, "100%", "Available", "HDFC-ERGO-BIKE-4501", "2027-09-01", "2028-08-10", "2027-06-15", "AITP (All-India Tourist Permit)", "ME3H450RE99001"],
        ["DL 01 AX 9911", "Toyota", "Fortuner Legender 4x4", "Delhi NCR - Aerocity Transit Hub", "New Delhi", "Pearl White", 22400, "100%", "Available", "TATA-AIG-DEL-9911", "2027-03-30", "2028-02-14", "2027-01-10", "AITP (All-India Tourist Permit)", "MBJ82FT40N90203"],
        ["GA 03 C 5522", "Mahindra", "Thar Earth Edition AX (O) Hard Top", "Goa - Panjim Waterfront Hub", "Panjim", "Napoli Black", 11300, "100%", "Available", "BAJAJ-ALLIANZ-GA-5522", "2027-08-20", "2028-07-15", "2027-05-12", "AITP (All-India Tourist Permit)", "MA1TA2TH4RP90405"],
        ["HP 01 HM 4502", "Royal Enfield", "Himalayan 450", "Manali - Himalayan Base Yard", "Manali", "Slate Himalayan", 8900, "100%", "Available", "ICICI-LOMBARD-HP-4502", "2027-05-18", "2028-04-20", "2027-02-14", "AITP (All-India Tourist Permit)", "ME3H450RE99002"],
        ["KA 05 MN 3344", "Hyundai", "Creta SX (O) Turbo DCT", "Bengaluru - Indiranagar Hub", "Bengaluru", "Titan Grey Metallic", 13500, "100%", "Available", "NEW-INDIA-KA-3344", "2027-07-15", "2028-06-18", "2027-04-22", "AITP (All-India Tourist Permit)", "MALC751SX90881"]
    ]

    for row_idx, r_data in enumerate(fleet_data, start=5):
        fill_to_use = alt_row_fill if row_idx % 2 == 0 else PatternFill(fill_type=None)
        for col_idx, val in enumerate(r_data, start=1):
            cell = ws3.cell(row=row_idx, column=col_idx, value=val)
            cell.font = bold_font if col_idx in [1, 9] else regular_font
            cell.border = cell_border
            if fill_to_use.fill_type:
                cell.fill = fill_to_use

            if col_idx == 7: # Odometer
                cell.number_format = "#,##0 km"
                cell.alignment = Alignment(horizontal="right", vertical="center")
            elif col_idx in [1, 5, 8, 9, 11, 12, 13]:
                cell.alignment = Alignment(horizontal="center", vertical="center")
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center")

    # =========================================================================
    # AUTO-FIT COLUMN WIDTHS ACROSS ALL SHEETS
    # =========================================================================
    for ws in [ws1, ws2, ws3]:
        ws.row_dimensions[4].height = 28 # Header row height
        for col in ws.columns:
            max_len = 0
            col_letter = get_column_letter(col[0].column)
            for cell in col:
                if cell.row < 4:
                    continue # Skip title rows for width calculation
                if cell.value:
                    val_str = str(cell.value)
                    max_len = max(max_len, len(val_str))
            ws.column_dimensions[col_letter].width = max(max_len + 4, 12)
        # Freeze top 4 rows
        ws.freeze_panes = "A5"

    output_path = r"c:\Users\Uzair\Documents\DriveMate\DriveMate_Hubs_and_Fleet_Inventory.xlsx"
    wb.save(output_path)
    print(f"[Success] Workbook saved cleanly at: {output_path}")

if __name__ == "__main__":
    build_excel()
