// Lets any screen open the same meal-entry sheet the Scan button opens (BottomNav owns it).
export const OPEN_CAPTURE = "tp:open-capture";
export const OPEN_MANUAL = "tp:open-manual";

export const openMealCapture = () => window.dispatchEvent(new Event(OPEN_CAPTURE));
export const openManualMeal = () => window.dispatchEvent(new Event(OPEN_MANUAL));
