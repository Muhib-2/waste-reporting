// One colour per status, used everywhere.
export const STATUSES = ['submitted', 'verified', 'in_progress', 'resolved', 'rejected'];

export const STATUS_INFO = {
  submitted:   { label: 'Submitted',   color: '#8a90a2', badge: 'bg-[#F0F1F5] text-[#555D70]' },
  verified:    { label: 'Verified',    color: '#4a8de0', badge: 'bg-[#DDEEFF] text-[#245CA8]' },
  in_progress: { label: 'In progress', color: '#f0a43a', badge: 'bg-[#FFF0D6] text-[#975500]' },
  resolved:    { label: 'Resolved',    color: '#2fbf87', badge: 'bg-[#DCF8EC] text-[#127A53]' },
  rejected:    { label: 'Rejected',    color: '#e8596e', badge: 'bg-[#FFE2E5] text-[#B72E43]' },
};

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
