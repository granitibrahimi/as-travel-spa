// Badge colours for request stages and outcomes (ids from the API's SimpleTaskStatus).
const BADGE = {
    1: 'bg-red-100 text-red-700', // New
    5: 'bg-blue-100 text-blue-700', // In conversation
    6: 'bg-amber-100 text-amber-800', // Offer sent
    7: 'bg-violet-100 text-violet-700', // Booking pending
    8: 'bg-cyan-100 text-cyan-800', // Reservation support
    10: 'bg-green-100 text-green-700', // Won
    11: 'bg-gray-200 text-gray-700', // Lost
    12: 'bg-teal-100 text-teal-700', // Resolved
    13: 'bg-gray-100 text-gray-500', // Outcome unknown
};

const DOT = {
    1: 'bg-red-500',
    5: 'bg-blue-500',
    6: 'bg-amber-500',
    7: 'bg-violet-500',
    8: 'bg-cyan-500',
    10: 'bg-green-500',
    11: 'bg-gray-500',
    12: 'bg-teal-500',
    13: 'bg-gray-300',
};

export function requestStatusClass(status) {
    return BADGE[status?.id ?? status] ?? 'bg-gray-100 text-gray-600';
}

// Solid dot colour per status, for the board column headers.
export function requestStatusDotClass(status) {
    return DOT[status?.id ?? status] ?? 'bg-gray-400';
}
