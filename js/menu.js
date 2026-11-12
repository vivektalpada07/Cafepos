/* ================================================================
   MENU — edit this file to change items, prices and photos.
   (In Part 2 the owner will be able to edit the menu from the panel.)

   img:   put your photo in /images and write its name, e.g. "images/croissant.jpg"
          leave "" to show the emoji instead.
   price: in rupees (before GST)
================================================================ */
const CATEGORIES = [
  { id: 'breakfast', name: 'Breakfast',          icon: '🥐' },
  { id: 'toastie',   name: 'Toastie & Wrap',     icon: '🥪' },
  { id: 'bowls',     name: 'Bowls',              icon: '🥗' },
  { id: 'bites',     name: 'Bites & Sweet',      icon: '🍟' },
  { id: 'coffee',    name: 'Coffee',             icon: '☕' },
  { id: 'iced',      name: 'Iced Coffee',        icon: '🧊' },
  { id: 'signature', name: 'Signature & More',   icon: '🌿' },
];

const DEFAULT_MENU = [
  { id: 'b1', cat: 'breakfast', name: 'Butter Croissant',       price: 190, emoji: '🥐', img: '' },
  { id: 'b2', cat: 'breakfast', name: 'Smashed Avocado Toast',  price: 320, emoji: '🥑', img: '' },
  { id: 'b3', cat: 'breakfast', name: 'Chocolate Pancakes',     price: 280, emoji: '🥞', img: '' },
  { id: 'b4', cat: 'breakfast', name: 'Mango Pancakes',         price: 300, emoji: '🥭', img: '' },

  { id: 't1', cat: 'toastie',   name: 'Paneer Tikka Wrap',      price: 240, emoji: '🌯', img: '' },
  { id: 't2', cat: 'toastie',   name: 'Veg Grilled Toastie',    price: 220, emoji: '🥪', img: '' },
  { id: 't3', cat: 'toastie',   name: 'Cheese Corn Toastie',    price: 230, emoji: '🧀', img: '' },

  { id: 'w1', cat: 'bowls',     name: 'Roasted Veggie Bowl',    price: 340, emoji: '🥗', img: '' },
  { id: 'w2', cat: 'bowls',     name: 'Pesto Pasta Bowl',       price: 320, emoji: '🍝', img: '' },

  { id: 's1', cat: 'bites',     name: 'Peri Peri Fries',        price: 180, emoji: '🍟', img: '' },
  { id: 's2', cat: 'bites',     name: 'Walnut Brownie',         price: 160, emoji: '🍫', img: '' },
  { id: 's3', cat: 'bites',     name: 'Choco Chip Cookie',      price: 90,  emoji: '🍪', img: '' },

  { id: 'c1', cat: 'coffee',    name: 'Espresso',               price: 120, emoji: '☕', img: '' },
  { id: 'c2', cat: 'coffee',    name: 'Cappuccino',             price: 180, emoji: '☕', img: '' },
  { id: 'c3', cat: 'coffee',    name: 'Café Latte',             price: 200, emoji: '☕', img: '' },

  { id: 'i1', cat: 'iced',      name: 'Iced Americano',         price: 180, emoji: '🧊', img: '' },
  { id: 'i2', cat: 'iced',      name: 'Iced Latte',             price: 220, emoji: '🧋', img: '' },
  { id: 'i3', cat: 'iced',      name: 'Cold Brew',              price: 220, emoji: '🥤', img: '' },

  { id: 'g1', cat: 'signature', name: 'Hazelnut Frappe',        price: 260, emoji: '🥤', img: '' },
  { id: 'g2', cat: 'signature', name: 'Hot Chocolate',          price: 220, emoji: '🍫', img: '' },
  { id: 'g3', cat: 'signature', name: 'Masala Chai',            price: 90,  emoji: '🍵', img: '' },
];
