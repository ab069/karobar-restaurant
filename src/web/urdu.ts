/** Readable English for this app's roles, activity and codes. */
export const labels: Record<string, string> = {
  "waiter": "Waiter", "kitchen": "Kitchen", "dine_in": "Dine-in", "takeaway": "Takeaway", "delivery": "Delivery",
  "order.cancel": "Cancelled a dish", "order.fee": "Changed a delivery fee", "table.create": "Added a table", "table.update": "Changed a table", "restaurant.update": "Changed the service charge",
  "detail.serviceRate": "Service charge", "detail.dishes": "Dishes", "detail.order": "Order", "money.deliveryFee": "Delivery fee", "detail.area": "Area", "detail.seats": "Seats",
  "No items yet. Add what you sell on the Items page.": "No dishes yet. Add them on the Menu page.",
  "No items yet. Ask a manager to add them.": "No dishes yet. Ask a manager to add them.",
  "Scan a barcode or type a name": "Find a dish",
};

// Written by a developer. Needs a native reader's review before a restaurant depends on it.
export const urdu: Record<string, string> = {
  "waiter": "ویٹر", "kitchen": "کچن", "dine_in": "ٹیبل", "takeaway": "پارسل", "delivery": "ڈیلیوری",
  "order.cancel": "ڈش منسوخ کی", "order.fee": "ڈیلیوری فیس بدلی", "table.create": "ٹیبل شامل کی", "table.update": "ٹیبل میں تبدیلی", "restaurant.update": "سروس چارج بدلا",
  "detail.serviceRate": "سروس چارج", "detail.dishes": "تعداد", "detail.order": "آرڈر", "money.deliveryFee": "ڈیلیوری فیس", "detail.area": "حصہ", "detail.seats": "نشستیں",
  "No items yet. Add what you sell on the Items page.": "ابھی کوئی ڈش نہیں۔ مینو کے صفحے پر شامل کریں۔", "No items yet. Ask a manager to add them.": "ابھی کوئی ڈش نہیں۔ مینیجر سے شامل کروائیں۔",
  "Scan a barcode or type a name": "ڈش تلاش کریں",
  "Orders": "آرڈر", "Order": "آرڈر", "Kitchen": "کچن", "Menu": "مینو", "New takeaway": "نیا پارسل", "New delivery": "نئی ڈیلیوری",
  "{n} min": "{n} منٹ", "{n} seats": "{n} نشستیں", "Ready to serve": "پیش کرنے کو تیار", "Cooking": "پک رہا ہے", "Ready": "تیار", "Paid": "ادا شدہ", "Open": "کھلا",
  "No tables yet. The owner can add them in Settings.": "ابھی کوئی ٹیبل نہیں۔ مالک سیٹنگز میں شامل کر سکتا ہے۔",
  "Takeaway and delivery": "پارسل اور ڈیلیوری", "Nothing waiting.": "کچھ باقی نہیں۔", "For": "کس کے لیے", "Progress": "صورتحال", "To pay": "واجب رقم",
  "Sent to the kitchen": "کچن کو بھیج دیا", "Send to the kitchen": "کچن کو بھیجیں", "Pick dishes, then send them to the kitchen.": "ڈشیں چنیں، پھر کچن کو بھیجیں۔",
  "Back": "واپس", "Details": "تفصیل", "Not sent yet": "ابھی نہیں بھیجے", "Add a note": "نوٹ لکھیں", "One less {name}": "{name} ایک کم", "One more {name}": "{name} ایک اور",
  "Served: {n} ready": "پیش کر دیے: {n} تیار", "Handed over: {n} ready": "حوالے کر دیے: {n} تیار", "Cancel dishes": "ڈشیں منسوخ کریں", "Cancel these dishes": "یہ ڈشیں منسوخ کریں",
  "Choose the dishes to cancel": "منسوخ کرنے والی ڈشیں چنیں", "Leave without sending?": "بھیجے بغیر جانا ہے؟",
  "{n} dishes have not gone to the kitchen. They will be lost.": "{n} ڈشیں کچن کو نہیں گئیں۔ یہ ضائع ہو جائیں گی۔", "Stay here": "یہیں رہیں", "Leave": "چھوڑ دیں",
  "Note for the kitchen": "کچن کے لیے نوٹ", "Less spicy, no onion": "کم مرچ، پیاز نہیں", "Order details": "آرڈر کی تفصیل", "Table": "ٹیبل", "Guests": "مہمان",
  "Enter how many guests there are": "مہمانوں کی تعداد لکھیں", "Delivery fee": "ڈیلیوری فیس", "The kitchen sees this.": "کچن کو یہ نظر آتا ہے۔",
  "Bill": "بل", "To split the bill, untick what someone else will pay for.": "بل تقسیم کرنے کے لیے وہ چیزیں ہٹا دیں جو کوئی اور ادا کرے گا۔", "Choose what to pay for": "چنیں کہ کس کی ادائیگی کرنی ہے",
  "Service charge": "سروس چارج", "Delivery": "ڈیلیوری", "Service charge, %": "سروس چارج، %", "Save service charge": "سروس چارج محفوظ کریں", "Added to dine-in bills. Use 0 for none.": "ٹیبل کے بل میں شامل ہوتا ہے۔ نہ لینا ہو تو 0 لکھیں۔",
  "Nothing to cook. New orders appear here by themselves.": "پکانے کو کچھ نہیں۔ نئے آرڈر خود یہاں آ جائیں گے۔", "All ready": "سب تیار",
  "The kitchen makes this": "یہ کچن میں بنتا ہے", "Tables": "ٹیبل", "Add table": "ٹیبل شامل کریں", "Edit table": "ٹیبل میں تبدیلی", "Add your tables to take dine-in orders.": "ٹیبل کے آرڈر لینے کے لیے ٹیبل شامل کریں۔",
  "Not in use": "استعمال میں نہیں", "In use": "استعمال میں ہے", "Name or number": "نام یا نمبر", "Area (optional)": "حصہ (اختیاری)", "Such as Hall, Family or Garden": "جیسے ہال، فیملی یا باغ", "Seats": "نشستیں",
  "Only a dine-in order has a table": "ٹیبل صرف ریسٹورنٹ میں کھانے کے آرڈر کی ہوتی ہے", "Order not found": "آرڈر نہیں ملا", "Table not found": "ٹیبل نہیں ملی",
  "Choose a table": "ٹیبل چنیں", "A delivery needs an address": "ڈیلیوری کے لیے پتہ ضروری ہے", "This order is already closed": "یہ آرڈر بند ہو چکا ہے",
  "Someone else just opened this table. Go back and choose it again.": "کسی اور نے ابھی یہ ٹیبل کھولی ہے۔ واپس جا کر دوبارہ چنیں۔", "That table already has an order": "اس ٹیبل پر پہلے سے آرڈر ہے",
  "This order has changed. Check it and try again.": "یہ آرڈر بدل گیا ہے۔ دیکھ کر دوبارہ کوشش کریں۔", "A dish on this order is no longer sold": "اس آرڈر کی ایک ڈش اب نہیں ملتی", "This table has an open order": "اس ٹیبل پر آرڈر کھلا ہے",
};
