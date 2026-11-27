// API client service for ZERO HUNGER HUB

const API_BASE = '/api';

function getHeaders(isFormData = false) {
  const token = localStorage.getItem('zhh_token');
  const headers = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function handleResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `HTTP error ${response.status}`);
  }
  return data;
}

export const api = {
  // Auth
  async login(email, password, role) {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, role })
    });
    return handleResponse(res);
  },

  async register(formData) {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData)
    });
    return handleResponse(res);
  },

  async getMe() {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async updateLocation(latitude, longitude, address) {
    const res = await fetch(`${API_BASE}/auth/update-location`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ latitude, longitude, address })
    });
    return handleResponse(res);
  },

  async getDemoUsers() {
    const res = await fetch(`${API_BASE}/auth/demo-users`);
    return handleResponse(res);
  },

  // Donations
  async getDonations(params = {}) {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE}/donations?${query}`);
    return handleResponse(res);
  },

  async getDonationDetails(id) {
    const res = await fetch(`${API_BASE}/donations/${id}`);
    return handleResponse(res);
  },

  async createDonation(formData) {
    const res = await fetch(`${API_BASE}/donations`, {
      method: 'POST',
      headers: getHeaders(true),
      body: formData
    });
    return handleResponse(res);
  },

  async updateDonation(id, data) {
    const res = await fetch(`${API_BASE}/donations/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return handleResponse(res);
  },

  async cancelDonation(id) {
    const res = await fetch(`${API_BASE}/donations/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async getMyDonations() {
    const res = await fetch(`${API_BASE}/donations/donor/my`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  // Requests
  async createRequest(data) {
    const res = await fetch(`${API_BASE}/requests`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return handleResponse(res);
  },

  async getMyRequests() {
    const res = await fetch(`${API_BASE}/requests/receiver/my`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async confirmReceipt(requestId, data) {
    const res = await fetch(`${API_BASE}/requests/${requestId}/confirm-receipt`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    return handleResponse(res);
  },

  async acceptRequest(requestId) {
    const res = await fetch(`${API_BASE}/requests/${requestId}/accept`, {
      method: 'POST',
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  // NGO
  async getNgoDashboard() {
    const res = await fetch(`${API_BASE}/ngo/dashboard`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async getCentralRedistribution() {
    const res = await fetch(`${API_BASE}/ngo/central-redistribution`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async verifyDonation(donationId, status, rejection_reason) {
    const res = await fetch(`${API_BASE}/ngo/donations/${donationId}/verify`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ status, rejection_reason })
    });
    return handleResponse(res);
  },

  async assignVolunteer(requestId, volunteerId) {
    const res = await fetch(`${API_BASE}/ngo/requests/${requestId}/assign-volunteer`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ volunteer_id: volunteerId })
    });
    return handleResponse(res);
  },

  async getNgoVolunteers() {
    const res = await fetch(`${API_BASE}/ngo/volunteers`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async getNearbyVolunteers(pickup_lat, pickup_lng, radius = 5) {
    const params = new URLSearchParams();
    if (pickup_lat != null) params.append('pickup_lat', pickup_lat);
    if (pickup_lng != null) params.append('pickup_lng', pickup_lng);
    if (radius != null) params.append('radius', radius);
    const res = await fetch(`${API_BASE}/ngo/volunteers/nearby?${params.toString()}`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async getNgoReceivers() {
    const res = await fetch(`${API_BASE}/ngo/receivers`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  // Volunteer
  async getVolunteerDashboard() {
    const res = await fetch(`${API_BASE}/volunteers/dashboard`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async getAvailableVolunteerTasks() {
    const res = await fetch(`${API_BASE}/volunteers/tasks/available`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async acceptAssignment(assignmentId) {
    const res = await fetch(`${API_BASE}/volunteers/assignments/${assignmentId}/accept`, {
      method: 'POST',
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async updateAssignmentStatus(assignmentId, formData) {
    const res = await fetch(`${API_BASE}/volunteers/assignments/${assignmentId}/status`, {
      method: 'PUT',
      headers: getHeaders(true),
      body: formData
    });
    return handleResponse(res);
  },

  async updateVolunteerLocation(assignmentId, latitude, longitude, speed = 25) {
    const res = await fetch(`${API_BASE}/volunteers/location`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        assignment_id: assignmentId,
        latitude,
        longitude,
        speed
      })
    });
    return handleResponse(res);
  },

  async toggleVolunteerAvailability() {
    const res = await fetch(`${API_BASE}/volunteers/toggle-availability`, {
      method: 'PUT',
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  // Tracking
  async getTracking(id) {
    const res = await fetch(`${API_BASE}/tracking/${id}`);
    return handleResponse(res);
  },

  async simulateTrackingStep(assignmentId, progressPercent) {
    const res = await fetch(`${API_BASE}/tracking/${assignmentId}/simulate-step`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ progressPercent })
    });
    return handleResponse(res);
  },

  // Notifications
  async getNotifications() {
    const res = await fetch(`${API_BASE}/notifications`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async markNotificationRead(id) {
    const res = await fetch(`${API_BASE}/notifications/${id}/read`, {
      method: 'PUT',
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async markAllNotificationsRead() {
    const res = await fetch(`${API_BASE}/notifications/read-all`, {
      method: 'PUT',
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async getSmsHistory() {
    const res = await fetch(`${API_BASE}/notifications/sms-history`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  // Reports
  async getAnalytics() {
    const res = await fetch(`${API_BASE}/reports/analytics`);
    return handleResponse(res);
  },

  // Admin
  async getAdminOverview() {
    const res = await fetch(`${API_BASE}/admin/overview`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async getAdminUsers() {
    const res = await fetch(`${API_BASE}/admin/users`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async toggleUserVerification(id) {
    const res = await fetch(`${API_BASE}/admin/users/${id}/toggle-verify`, {
      method: 'PUT',
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async getAdminComplaints() {
    const res = await fetch(`${API_BASE}/admin/complaints`, {
      headers: getHeaders()
    });
    return handleResponse(res);
  },

  async resolveComplaint(id) {
    const res = await fetch(`${API_BASE}/admin/complaints/${id}/resolve`, {
      method: 'PUT',
      headers: getHeaders()
    });
    return handleResponse(res);
  }
};
