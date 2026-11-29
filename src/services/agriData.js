import * as owner from '../data/ownerData.js';
import * as admin from '../data/adminData.js';

export * from '../data/ownerData.js';
export * from '../data/adminData.js';

const later = (value) => Promise.resolve(value);

export const getFarm = () => later(owner.farm);
export const getBookings = () => later(owner.bookings);
export const getReviews = () => later(owner.reviews);
export const getOpeningDays = () => later(owner.openingDays);
export const getMonthlyIncome = () => later(owner.monthlyIncome);

export const getAdminMetrics = () => later(admin.metrics);
export const getBookingBars = () => later(admin.bookingBars);
export const getActivity = () => later(admin.activity);
export const getApprovals = () => later(admin.approvals);
export const getApplicant = () => later(admin.applicant);
export const getUsers = () => later(admin.users);
export const getCategories = () => later(admin.categories);

export const formatPeso = owner.peso;
