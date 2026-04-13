// Initialize application
document.addEventListener('DOMContentLoaded', function() {
    // Check authentication status on every page
    checkAuthStatus();
    
    // Initialize page-specific functionality
    initializePage();
});

// Initialize page based on current URL
function initializePage() {
    const path = window.location.pathname;
    
    if (path.includes('index.html') || path === '/') {
        loadCategoriesForFilter();
        loadNews();
    }
    
    if (path.includes('categories.html')) {
        loadCategoriesForFilter();
        loadNews(1, true);
    }
    
    if (path.includes('news.html')) {
        const urlParams = new URLSearchParams(window.location.search);
        const newsId = urlParams.get('id');
        if (newsId) {
            loadSingleNews(newsId);
        }
    }
    
    if (path.includes('admin/')) {
        // Check admin access
        if (!isAuthenticated() || !isAdmin()) {
            alert('Admin access required');
            window.location.href = '../login.html';
            return;
        }
        
        if (path.includes('dashboard.html')) {
            loadAdminDashboard();
        }
        
        if (path.includes('manage-categories.html')) {
            loadCategories();
        }
    }
}

// Admin dashboard functions
async function loadAdminDashboard() {
    try {
        // Load stats
        const [newsResponse, categoriesResponse] = await Promise.all([
            fetch(`${API_BASE_URL}/api/news?page=1&pageSize=100`),
            fetch(`${API_BASE_URL}/api/categories`)
        ]);
        
        if (newsResponse.ok && categoriesResponse.ok) {
            const newsData = await newsResponse.json();
            const categories = await categoriesResponse.json();
            
            document.getElementById('totalNews').textContent = newsData.pagination.totalCount;
            document.getElementById('totalCategories').textContent = categories.length;
        }
    } catch (error) {
        console.error('Error loading dashboard:', error);
    }
}

// Utility function for API calls with error handling
async function apiCall(url, options = {}) {
    try {
        const response = await fetch(url, options);
        
        if (response.status === 401) {
            // Unauthorized - redirect to login
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            window.location.href = 'login.html';
            return null;
        }
        
        if (response.status === 403) {
            // Forbidden - not admin
            alert('Access denied. Admin privileges required.');
            return null;
        }
        
        return response;
    } catch (error) {
        console.error('API call error:', error);
        alert('Network error. Please try again.');
        return null;
    }
}