// ===== كل الإعدادات هنا =====

// نفس الكلمة اللي في كود البوردة
export const TOPIC = 'hg-7f3k9q';
export const BROKER = 'wss://broker.hivemq.com:8884/mqtt';

// الأجهزة: عشان تزود جهاز، انسخ سطر وغير فيه، وزود نفس الـ id في كود البوردة
// fingers = عدد الصوابع اللي بتختاره (1 أو 2 أو 3)
// max     = أعلى درجة (اللمبات 3، المروحة 4)
export const DEVICES = [
  { id: 'lamp', name: 'اللمبات', fingers: 1, max: 3, icon: 'lamp' },
  { id: 'fan', name: 'المروحة', fingers: 2, max: 4, icon: 'fan' },
];

// حركات الإيد التانية
export const CONTROLS = {
  palm: { action: 'on', label: 'تشغيل', emoji: '✋' },
  fist: { action: 'off', label: 'إطفاء', emoji: '✊', holdMs: 400 }, // أطول شوية: الإيد بتبقى مقفولة وهي طالعة
  thumb_up: { action: 'up', label: 'زيادة', emoji: '👍', repeat: true },
  thumb_down: { action: 'down', label: 'تقليل', emoji: '👎', repeat: true },
};

export const HOLD_MS = 200;     // لازم الحركة تثبت قد إيه عشان تتنفذ
export const REPEAT_MS = 650;   // الزيادة والتقليل بيتكرروا كل قد إيه
