/**
 * DriveMate India About Us Controller
 * Serves brand information, founder message, core pillars, and Indian rental metrics.
 */

exports.getAboutData = (req, res) => {
  const aboutData = {
    brand: {
      name: 'DriveMate',
      tagline: 'Rent the drive, own the journey.',
      headline: "India’s Most Trusted Self-Drive Car & Bike Rental Platform.",
      subheadline: 'Say goodbye to surge pricing, hidden security deposit deductions, and paperwork queues. DriveMate puts the keys to India’s best self-drive SUVs, cars, and bikes directly in your hands.',
      originStory: {
        title: 'Transforming Vehicle Rental Across India',
        paragraphs: [
          'DriveMate was founded to solve the biggest headaches in the Indian vehicle rental market: unfair damage deductions, deceptive fuel policies, lack of vehicle cleanliness, and rigid restrictions on where you can travel.',
          'We built an honest, tech-driven self-drive ecosystem with All India Tourist Permits (AITP), FASTag-enabled fleets, transparent ₹ per-day pricing, and zero-deposit options. From the coastal Konkan highways to the high Himalayan mountain passes, DriveMate is your reliable road companion.'
        ]
      }
    },
    founder: {
      name: 'Uzer Shaikh',
      title: 'Founder & Owner',
      roleDescription: 'Automotive Enthusiast & Mobility Innovator',
      quote: 'Renting a car or bike in India should be as simple, honest, and exciting as the road trip itself. At DriveMate, we eliminated hidden charges and complicated security deposits so every explorer can focus purely on the joy of driving.',
      bio: 'An avid automotive traveler who has driven thousands of kilometers across India’s national highways and ghats, Uzer built DriveMate to deliver world-class vehicle rental standards tailored for Indian drivers.'
    },
    corePillars: [
      {
        id: 'exploration-ready',
        title: 'Exploration Ready',
        description: 'All-India Tourist Permit (AITP), FASTag equipped, and 100-point inspected SUVs, cars, and adventure motorcycles.',
        icon: 'mountain'
      },
      {
        id: 'transparent-pricing',
        title: '100% Transparent (₹)',
        description: 'Zero hidden fees, transparent GST invoices, and zero unexpected security deposit deductions.',
        icon: 'shield-check'
      },
      {
        id: 'seamless-booking',
        title: 'Seamless Digital Booking',
        description: 'Instant 2-minute booking via Aadhaar & Driving Licence verification, with flexible doorstep delivery.',
        icon: 'calendar-check'
      },
      {
        id: 'roadside-support',
        title: '24/7 Highway Roadside Assistance',
        description: 'Pan-India towing, flat-tyre support, battery jumpstarts, and emergency dispatch on all major national highways.',
        icon: 'life-buoy'
      }
    ],
    metrics: [
      { label: 'Kilometers Driven', value: '1,00,000+', description: 'Across national highways, ghats & mountain passes' },
      { label: 'Happy Explorers', value: '99%', description: 'Verified customer satisfaction rate across India' },
      { label: 'Major Indian Cities', value: '15+', description: 'Hubs across Mumbai, Bengaluru, Delhi, Goa & Pune' },
      { label: 'Highway Assistance', value: '24/7', description: 'Active roadside companion anywhere in India' }
    ]
  };

  return res.status(200).json({
    success: true,
    data: aboutData
  });
};
