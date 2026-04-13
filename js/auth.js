const API_BASE_URL = 'https://globaltimesbd.com';

// Enhanced register function with better debugging
async function register(userData) {
    try {
        console.log('Attempting registration with:', {
            ...userData,
            password: '***' // Don't log actual password
        });

        const response = await fetch(`${API_BASE_URL}/api/Auth/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({
                firstName: userData.firstName.trim(),
                lastName: userData.lastName.trim(),
                email: userData.email.trim(),
                password: userData.password
            })
        });

        console.log('Response status:', response.status);
        console.log('Response headers:', Object.fromEntries(response.headers.entries()));

        // Get response text first to handle both success and error cases
        const responseText = await response.text();
        console.log('Raw response:', responseText);

        let data;
        try {
            data = responseText ? JSON.parse(responseText) : {};
        } catch (parseError) {
            console.error('Failed to parse JSON response:', parseError);
            console.log('Response text was:', responseText);
            return {
                success: false,
                message: 'Invalid response from server'
            };
        }

        if (response.ok) {
            console.log('Registration successful:', data);
            return {
                success: true,
                message: data.message || 'Registration successful! Please login.',
                data: data
            };
        } else {
            // Handle different error response formats
            const errorMessage = data.message ||
                data.title ||
                data.errors ||
                `Registration failed: ${response.status} ${response.statusText}`;

            console.error('Registration failed:', errorMessage);
            return {
                success: false,
                message: errorMessage,
                status: response.status,
                data: data
            };
        }
    } catch (error) {
        console.error('Registration network error:', error);
        return {
            success: false,
            message: 'Network error. Please check your connection and try again.',
            error: error.message
        };
    }
}

// Test API connection
async function testApiConnection() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/Auth/test`, {
            method: 'GET',
            headers: {
                'Accept': 'application/json'
            }
        });
        console.log('API connection test:', response.status);
        return response.ok;
    } catch (error) {
        console.error('API connection test failed:', error);
        return false;
    }
}

// Enhanced login function
async function login(email, password) {
    try {
        console.log('Attempting login for:', email);

        const response = await fetch(`${API_BASE_URL}/api/Auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({
                email: email.trim(),
                password: password
            })
        });

        console.log('Login response status:', response.status);

        const responseText = await response.text();
        console.log('Login raw response:', responseText);

        let data;
        try {
            data = responseText ? JSON.parse(responseText) : {};
        } catch (parseError) {
            console.error('Failed to parse login response:', parseError);
            return {
                success: false,
                message: 'Invalid response from server'
            };
        }

        if (response.ok) {
            // Store token and user data
            if (data.token) {
                localStorage.setItem('token', data.token);
            }
            if (data.user) {
                localStorage.setItem('user', JSON.stringify(data.user));
            }

            console.log('Login successful:', data.user);
            return {
                success: true,
                user: data.user,
                message: 'Login successful!'
            };
        } else {
            const errorMessage = data.message ||
                `Login failed: ${response.status}`;

            console.error('Login failed:', errorMessage);
            return {
                success: false,
                message: errorMessage
            };
        }
    } catch (error) {
        console.error('Login network error:', error);
        return {
            success: false,
            message: 'Network error. Please check your connection and try again.'
        };
    }
}

// Check authentication status with better error handling
function checkAuthStatus() {
    try {
        const token = localStorage.getItem('token');
        const userData = localStorage.getItem('user');

        if (!token || !userData) {
            console.log('No auth data found in localStorage');
            return false;
        }

        const user = JSON.parse(userData);

        // Update UI elements safely
        const authButtons = document.getElementById('authButtons');
        const userMenu = document.getElementById('userMenu');
        const userName = document.getElementById('userName');
        const adminLink = document.getElementById('adminLink');

        if (authButtons) {
            authButtons.style.display = 'none';
            console.log('Hidden auth buttons');
        }
        if (userMenu) {
            userMenu.style.display = 'flex';
            console.log('Showing user menu');
        }
        if (userName) {
            userName.textContent = user.firstName || user.email || 'User';
            console.log('Set user name to:', userName.textContent);
        }

        // Show admin link if user is admin
        if (adminLink && user.roles && user.roles.includes('Admin')) {
            adminLink.style.display = 'inline-block';
            console.log('User is admin, showing admin link');
        }

        console.log('Auth check successful for user:', user.email);
        return true;
    } catch (error) {
        console.error('Error checking auth status:', error);
        // Clear invalid data
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        return false;
    }
}

// Logout function with cleanup
function logout() {
    console.log('Logging out user');
    // Clear all auth data
    localStorage.removeItem('token');
    localStorage.removeItem('user');

    // Redirect to home page
    window.location.href = 'index.html';
}

// Get auth headers for API calls
function getAuthHeaders() {
    const token = localStorage.getItem('token');
    if (!token) {
        console.warn('No token found for auth headers');
        return {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };
    }

    return {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': `Bearer ${token}`
    };
}

// Check if user is authenticated
function isAuthenticated() {
    const token = localStorage.getItem('token');
    const user = localStorage.getItem('user');

    if (!token || !user) {
        console.log('Not authenticated: missing token or user data');
        return false;
    }

    try {
        JSON.parse(user);
        console.log('User is authenticated');
        return true;
    } catch {
        // Invalid user data
        console.log('Not authenticated: invalid user data');
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        return false;
    }
}

// Check if user is admin
function isAdmin() {
    try {
        const userData = localStorage.getItem('user');
        if (!userData) {
            console.log('Not admin: no user data');
            return false;
        }

        const user = JSON.parse(userData);
        const isAdmin = user.roles && user.roles.includes('Admin');
        console.log('User admin status:', isAdmin);
        return isAdmin;
    } catch {
        console.log('Not admin: error parsing user data');
        return false;
    }
}

// Get current user info
function getCurrentUser() {
    try {
        const userData = localStorage.getItem('user');
        const user = userData ? JSON.parse(userData) : null;
        console.log('Current user:', user);
        return user;
    } catch {
        console.log('Error getting current user');
        return null;
    }
}

// Get current token
function getToken() {
    const token = localStorage.getItem('token');
    console.log('Token exists:', !!token);
    return token;
}

// Validate user session
function validateSession() {
    if (!isAuthenticated()) {
        console.log('Session validation failed: not authenticated');
        return false;
    }

    if (isTokenExpired()) {
        console.log('Session validation failed: token expired');
        logout();
        return false;
    }

    console.log('Session validation successful');
    return true;
}

// Basic token expiry check (you should implement proper JWT decoding)
function isTokenExpired() {
    const token = getToken();
    if (!token) return true;

    try {
        // This is a basic implementation
        // In production, you should decode the JWT and check the exp claim
        const tokenParts = token.split('.');
        if (tokenParts.length !== 3) {
            console.log('Token appears invalid');
            return true;
        }

        // For now, we'll assume token is valid if it exists
        // You should implement proper JWT expiration checking
        return false;
    } catch {
        console.log('Error checking token expiry');
        return true;
    }
}

// Redirect to login if not authenticated
function requireAuth(redirectUrl = 'auth/login.html') {
    if (!validateSession()) {
        console.log('Auth required, redirecting to:', redirectUrl);
        window.location.href = redirectUrl;
        return false;
    }
    console.log('Auth requirement satisfied');
    return true;
}

// Redirect to admin if not admin
function requireAdmin(redirectUrl = 'index.html') {
    if (!validateSession() || !isAdmin()) {
        console.log('Admin auth required, redirecting to:', redirectUrl);
        window.location.href = redirectUrl;
        return false;
    }
    console.log('Admin auth requirement satisfied');
    return true;
}

// Initialize auth on page load
document.addEventListener('DOMContentLoaded', function () {
    console.log('Initializing auth system...');

    /* 
    // Test API connection
    testApiConnection().then(connected => {
        console.log('API connection test result:', connected);
    });
    */

    // Auto-check auth status on page load
    checkAuthStatus();

    // Add global error handler for auth errors
    window.addEventListener('storage', function (e) {
        if (e.key === 'token' || e.key === 'user') {
            console.log('Auth storage changed, rechecking auth status');
            checkAuthStatus();
        }
    });
});

// Export for module usage (if needed)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        API_BASE_URL,
        checkAuthStatus,
        login,
        register,
        logout,
        getAuthHeaders,
        isAuthenticated,
        isAdmin,
        getCurrentUser,
        getToken,
        isTokenExpired,
        validateSession,
        requireAuth,
        requireAdmin,
        testApiConnection
    };
}