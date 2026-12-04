// Shared formatting helpers and constants used across HOMORA pages

export const CURRENT_YEAR = new Date().getFullYear();

// Matches 10-digit Indian mobile numbers starting with 6-9 (optional +91 prefix)
export const PHONE_PATTERN = '^(?:\\+?91[\\s\\-]?)?[6-9]\\d{9}$';

// Inline fallback SVG shown if a listing has no photos or an image fails to load
export const FALLBACK_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 520'%3E%3Crect width='800' height='520' fill='%23E8E6DF'/%3E%3Cpath d='M260 320l140-110 140 110v110H260V320z' fill='%23173D32' fill-opacity='.18'/%3E%3Crect x='370' y='340' width='60' height='90' fill='%23173D32' fill-opacity='.28'/%3E%3C/svg%3E";

export const AMENITY_OPTIONS = [
  'Parking',
  'Lift',
  'Power Backup',
  'Security',
  'Swimming Pool',
  'Gym',
  'Garden',
  'Air Conditioning'
];

export const BUDGET_OPTIONS = {
  sale: [
    ['', 'Any budget'],
    ['5000000', 'Up to ₹50 Lakh'],
    ['10000000', 'Up to ₹1 Cr'],
    ['25000000', 'Up to ₹2.5 Cr'],
    ['50000000', 'Up to ₹5 Cr']
  ],
  rent: [
    ['', 'Any budget'],
    ['25000', 'Up to ₹25,000/mo'],
    ['50000', 'Up to ₹50,000/mo'],
    ['100000', 'Up to ₹1 Lakh/mo'],
    ['200000', 'Up to ₹2 Lakh/mo']
  ],
  commercial: [
    ['', 'Any budget'],
    ['100000', 'Up to ₹1 Lakh'],
    ['10000000', 'Up to ₹1 Cr'],
    ['50000000', 'Up to ₹5 Cr']
  ]
};

// Formats Indian Rupee amounts into readable Cr / Lakh / INR strings
export function formatPrice(price) {
  const value = Number(price);
  if (!Number.isFinite(value)) return '₹0';
  if (value >= 10000000) {
    return `₹${(value / 10000000).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')} Cr`;
  }
  if (value >= 100000) {
    return `₹${(value / 100000).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')} Lakh`;
  }
  return `₹${value.toLocaleString('en-IN')}`;
}

export function onFallbackImage(event) {
  if (event.currentTarget.src !== FALLBACK_IMAGE) {
    event.currentTarget.src = FALLBACK_IMAGE;
  }
}
