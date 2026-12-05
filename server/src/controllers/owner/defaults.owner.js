const DEFAULT_CATEGORIES = [
  { id: 'cat-suv-4x4', name: '4x4 SUVs & Off-Roaders', slug: 'suv-4x4' },
  { id: 'cat-adv-bikes', name: 'Adventure & Touring Bikes', slug: 'adventure-bikes' },
  { id: 'cat-mpv', name: 'Family Cruisers & 7-Seaters', slug: 'family-mpv' },
  { id: 'cat-sedans', name: 'Premium Highway Sedans', slug: 'premium-sedans' }
];

const DEFAULT_MODELS = [
  { id: 'model-thar-4x4', brand: 'Mahindra', model_name: 'Thar 4x4 Hard-Top', model_year: 2024, category_id: 'cat-suv-4x4', transmission_type: 'automatic', fuel_type: 'diesel', seating_capacity: 4, base_daily_rate: 3800, security_deposit_amount: 5000, hero_image_url: '/images/thar_4x4_india.jpg' },
  { id: 'model-fortuner-4x4', brand: 'Toyota', model_name: 'Fortuner 4x4 AT', model_year: 2024, category_id: 'cat-suv-4x4', transmission_type: 'automatic', fuel_type: 'diesel', seating_capacity: 7, base_daily_rate: 6500, security_deposit_amount: 10000, hero_image_url: '/images/fortuner_suv_india.jpg' },
  { id: 'model-himalayan-450', brand: 'Royal Enfield', model_name: 'Himalayan 450 Expedition', model_year: 2024, category_id: 'cat-adv-bikes', transmission_type: 'manual', fuel_type: 'petrol', seating_capacity: 2, base_daily_rate: 2200, security_deposit_amount: 3000, hero_image_url: '/images/himalayan_bike_india.jpg' },
  { id: 'model-scorpio-n', brand: 'Mahindra', model_name: 'Scorpio-N 4x4 Z8L', model_year: 2024, category_id: 'cat-suv-4x4', transmission_type: 'automatic', fuel_type: 'diesel', seating_capacity: 7, base_daily_rate: 4500, security_deposit_amount: 7000, hero_image_url: '/images/fleet_suv_overland.jpg' }
];

const DEFAULT_BRANCHES = [
  { id: 'hub-pune-baner', branch_name: 'Pune - Baner Main Yard', city: 'Pune', state: 'Maharashtra', address: 'Baner Highstreet, Pune 411045' },
  { id: 'hub-mumbai-t2', branch_name: 'Mumbai - Airport Terminal 2 Hub', city: 'Mumbai', state: 'Maharashtra', address: 'CSMIA Terminal 2 Parking, Mumbai 400099' },
  { id: 'hub-delhi-aero', branch_name: 'Delhi NCR - Aerocity Transit Hub', city: 'New Delhi', state: 'Delhi', address: 'Asset 8, Aerocity, New Delhi 110037' },
  { id: 'hub-goa-panjim', branch_name: 'Goa - Panjim Waterfront Hub', city: 'Panjim', state: 'Goa', address: 'DB Marg, Panjim, Goa 403001' },
  { id: 'hub-blr-indira', branch_name: 'Bengaluru - 100ft Road Hub', city: 'Bengaluru', state: 'Karnataka', address: 'Indiranagar 100ft Rd, Bengaluru 560038' },
  { id: 'hub-manali-base', branch_name: 'Manali - Expedition Base Yard', city: 'Manali', state: 'Himachal Pradesh', address: 'Mall Road, Manali, HP 175131' }
];

module.exports = {
  DEFAULT_CATEGORIES,
  DEFAULT_MODELS,
  DEFAULT_BRANCHES
};
