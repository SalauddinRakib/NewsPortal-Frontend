// news.js - 24h Logic & Infinite Scroll
var API_BASE_URL = window.API_BASE_URL || 'https://globaltimesbd.com';
window.API_BASE_URL = API_BASE_URL;

window.currentLang = localStorage.getItem('selectedLang') || 'bn';

let currentPage = 1;
const pageSize = 10;
let isLoading = false;
let hasMore = true;
// ... (keeping existing vars)
let currentFilterDate = null; // null = Auto (24h/48h), or explicit Date object
let activeTimeWindow = null; // 'LAST_24H', 'PREVIOUS_24H', 'CUSTOM_DATE', or null (all)
let activeCategory = null; // Current category filter

// ==========================================
// 1. IMAGE CONFIGURATION
// ==========================================
const IMAGE_CONFIG = {
    defaultImage: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KICA8cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjMzQ5OGRiIi8+CiAgPHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxOCIgZmlsbD0id2hpdGUiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGR5PSIuM2VtIj5OZXdzIEltYWdlPC90ZXh0Pgo8L3N2Zz4K',
    placeholderImage: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODAwIiBoZWlnaHQ9IjQwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KICA8cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjMzQ5OGRiIi8+CiAgPHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIyNCIgZmlsbD0id2hpdGUiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGR5PSIuM2VtIj5OZXdzIEltYWdlPC90ZXh0Pgo8L3N2Zz4K'
};

// ==========================================
// 2. UTILITY FUNCTIONS
// ==========================================

function slugify(text) {
    if (!text) return "";
    return text.toString().toLowerCase()
        .replace(/\s+/g, '-')           // Replace spaces with -
        .replace(/[^\w\u0980-\u09FF-]+/g, '') // Remove all non-word chars (keeping Bangla range)
        .replace(/--+/g, '-')           // Replace multiple - with single -
        .replace(/^-+/, '')             // Trim - from start of text
        .replace(/-+$/, '');            // Trim - from end of text
}

function getNewsUrl(item) {
    const id = item.newsId || item.id || item.NewsId;
    const slug = slugify(item.title || "news");
    const lang = window.currentLang || 'bn';
    return `news-detail.html?id=${id}&slug=${slug}&lang=${lang}`;
}

function debounce(func, wait) {
    let timeout;
    return function (...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}

function getSafeImageUrl(imageUrl, isLarge = false) {
    if (!imageUrl || imageUrl === 'null' || imageUrl.trim() === '') {
        return isLarge ? IMAGE_CONFIG.placeholderImage : IMAGE_CONFIG.defaultImage;
    }
    if (imageUrl.match(/^(http|https|data):/i)) {
        return imageUrl;
    }

    // Remove leading slashes
    imageUrl = imageUrl.replace(/^\/+/, '');

    // If it already contains Uploads, just prepend the base URL
    if (imageUrl.toLowerCase().includes('uploads/')) {
        return `${API_BASE_URL}/${imageUrl}`;
    }

    // Otherwise assume it's in Uploads/Images
    return `${API_BASE_URL}/Uploads/Images/${imageUrl}`;
}

function handleImageError(img, isLarge = false) {
    if (img.getAttribute('data-failed') === 'true') return;
    img.src = isLarge ? IMAGE_CONFIG.placeholderImage : IMAGE_CONFIG.defaultImage;
    img.setAttribute('data-failed', 'true');
    img.onerror = null;
}

function toggleView(showGrid) {
    const newsGrid = document.getElementById('newsGrid');
    const defaultContent = document.getElementById('defaultNewsContent');
    const heroNews = document.getElementById('heroNews');

    if (showGrid) {
        if (newsGrid) newsGrid.style.display = 'block';
        if (defaultContent) defaultContent.style.display = 'none';
        if (heroNews && !defaultContent) heroNews.style.display = 'none';

        // Also scroll to grid if we just opened it
        if (window.scrollY < 100) {
            $('html, body').animate({ scrollTop: $("#newsGrid").offset().top - 150 }, 500);
        }
    } else {
        if (newsGrid) newsGrid.style.display = 'none';
        if (defaultContent) defaultContent.style.display = 'block';
        if (heroNews && !defaultContent) heroNews.style.display = 'block';
    }
}

// ==========================================
// 3. CACHE & COOKIE UTILITIES
// ==========================================

const CacheManager = {
    // Default expiration: 5 minutes
    DEFAULT_EXPIRY: 5 * 60 * 1000,
    MAX_CACHE_ENTRIES: 50, // Limit number of items to prevent quota issues

    getKey: (url) => `news_cache_${btoa(url).substring(0, 100)}`, // Truncated key to save space

    set: (url, data, expiry = null) => {
        try {
            const item = {
                data: data,
                timestamp: Date.now(),
                expiry: expiry || CacheManager.DEFAULT_EXPIRY
            };
            const key = CacheManager.getKey(url);

            try {
                localStorage.setItem(key, JSON.stringify(item));
            } catch (e) {
                if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
                    console.warn('Cache quota exceeded, cleaning up old entries...');
                    CacheManager.makeRoom();
                    // Retry once
                    localStorage.setItem(key, JSON.stringify(item));
                } else {
                    throw e;
                }
            }
        } catch (e) {
            console.error('Cache storage failed permanently:', e);
        }
    },

    makeRoom: () => {
        const keys = Object.keys(localStorage)
            .filter(key => key.startsWith('news_cache_'))
            .map(key => ({
                key,
                timestamp: JSON.parse(localStorage.getItem(key))?.timestamp || 0
            }))
            .sort((a, b) => a.timestamp - b.timestamp); // Oldest first

        // Remove oldest 20% of cache entries 
        const toRemove = Math.max(1, Math.ceil(keys.length * 0.2));
        for (let i = 0; i < toRemove; i++) {
            localStorage.removeItem(keys[i].key);
        }
    },

    get: (url) => {
        try {
            const key = CacheManager.getKey(url);
            const itemStr = localStorage.getItem(key);
            if (!itemStr) return null;

            const item = JSON.parse(itemStr);
            const now = Date.now();

            if (now - item.timestamp > item.expiry) {
                localStorage.removeItem(key);
                return null;
            }
            return item.data;
        } catch (e) {
            return null;
        }
    },

    remove: (url) => {
        localStorage.removeItem(CacheManager.getKey(url));
    },

    clear: () => {
        const keys = Object.keys(localStorage);
        keys.forEach(key => {
            if (key.startsWith('news_cache_')) localStorage.removeItem(key);
        });
    },

    prune: () => {
        // Periodically remove expired items to keep storage lean
        const keys = Object.keys(localStorage).filter(k => k.startsWith('news_cache_'));
        const now = Date.now();
        keys.forEach(key => {
            try {
                const item = JSON.parse(localStorage.getItem(key));
                if (now - item.timestamp > item.expiry) {
                    localStorage.removeItem(key);
                }
            } catch (e) {
                localStorage.removeItem(key);
            }
        });

        // Also limit the number of entries if it's getting too high
        if (keys.length > CacheManager.MAX_CACHE_ENTRIES) {
            CacheManager.makeRoom();
        }
    },

    forceClear: () => {
        CacheManager.clear();
        localStorage.removeItem('news_view_history');
        location.reload();
    },

    // Helper for fetching with cache
    fetchWithCache: async (url, expiry) => {
        const cached = CacheManager.get(url);
        if (cached) {
            console.log('Serving from cache:', url);
            return { ok: true, json: async () => cached, fromCache: true };
        }

        const response = await fetch(url);
        if (response.ok) {
            const clone = response.clone();
            const data = await clone.json();
            CacheManager.set(url, data, expiry);
            return response;
        }
        return response;
    }
};

const CookieManager = {
    set: (name, value, days) => {
        let expires = "";
        if (days) {
            const date = new Date();
            date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
            expires = "; expires=" + date.toUTCString();
        }
        document.cookie = name + "=" + (value || "") + expires + "; path=/";
    },
    get: (name) => {
        const nameEQ = name + "=";
        const ca = document.cookie.split(';');
        for (let i = 0; i < ca.length; i++) {
            let c = ca[i];
            while (c.charAt(0) == ' ') c = c.substring(1, c.length);
            if (c.indexOf(nameEQ) == 0) return c.substring(nameEQ.length, c.length);
        }
        return null;
    }
};

// ==========================================
// 4. CORE NEWS FUNCTIONS
// ==========================================

async function loadNews(page = 1, options = {}) {
    if (isLoading && page > 1) return;

    // Handle Category Option
    if (options.category !== undefined) {
        activeCategory = options.category;
    }

    // Reset if page 1
    if (page === 1) {
        hasMore = true;
        currentPage = 1;

        if (options.date) {
            currentFilterDate = new Date(options.date);
            activeTimeWindow = 'CUSTOM_DATE';
            toggleView(true); // Show grid
        } else if (options.resetFilter) {
            currentFilterDate = null;
            activeTimeWindow = null;
            activeCategory = null;
            toggleView(false); // Hide grid, show default
            return; // Stop here, we don't load news for default view (ui-interactions does)
        } else {
            // Regular load (search or category or just refresh)
            toggleView(true);
        }
    }

    if (!hasMore) return;

    isLoading = true;
    if (page === 1) showLoading();
    else showScrollLoader();

    const search = document.getElementById('mainSearchInput')?.value || '';
    const dateParam = currentFilterDate ? currentFilterDate.toISOString().split('T')[0] : '';

    try {
        let url = `${API_BASE_URL}/api/news?page=${page}&pageSize=${pageSize}&lang=${window.currentLang}`;
        if (activeCategory) url += `&category=${encodeURIComponent(activeCategory)}`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (dateParam && activeTimeWindow === 'CUSTOM_DATE') url += `&date=${dateParam}`;

        // Cache Strategy: 
        // Page 1: 2 minutes (keep it fresh-ish)
        // Older Pages: 15 minutes (change rarely)
        const cacheDuration = (page === 1) ? 2 * 60 * 1000 : 15 * 60 * 1000;

        // Use fetchWithCacheWrapper
        const response = await CacheManager.fetchWithCache(url, cacheDuration);

        if (response.ok) {
            const data = await response.json();
            let news = data.news || [];

            news = filterNewsByTimeWindow(news, page);

            if (page === 1) {
                displayNews(news, false);
                if (news.length === 0) showNoNewsMessage();
            } else {
                displayNews(news, true);
            }

            if (data.pagination && currentPage >= data.pagination.totalPages) {
                hasMore = false;
            } else if (news.length === 0) {
                hasMore = false;
            }

            currentPage = page;

        } else {
            throw new Error(`Failed to load news: ${response.status}`);
        }
    } catch (error) {
        console.error('Error loading news:', error);
        if (page === 1) showError('Failed to load news. Please try again.');
    } finally {
        isLoading = false;
        hideLoading();
        hideScrollLoader();
    }
}

function filterNewsByTimeWindow(newsItems, page) {
    if (newsItems.length === 0) return [];

    const now = new Date();
    const oneDay = 24 * 60 * 60 * 1000;

    // 1. Custom Date Filter (Calendar Click)
    if (activeTimeWindow === 'CUSTOM_DATE' && currentFilterDate) {
        // API now handles server-side filtering by date, so we can return all items
        return newsItems;
    }

    // 2. Bypass strict 24h filter if Category or Search is selected
    const search = document.getElementById('mainSearchInput')?.value || '';
    if (activeCategory || search) {
        return newsItems;
    }

    // 3. Logic: Only 24h news initially. If none, load previous 24h.
    if (page === 1 && !activeTimeWindow) {
        const last24h = newsItems.filter(item => (now - new Date(item.createdAt)) <= oneDay);

        if (last24h.length > 0) {
            activeTimeWindow = 'LAST_24H';
            return last24h;
        } else {
            const prev24h = newsItems.filter(item => {
                const diff = now - new Date(item.createdAt);
                return diff > oneDay && diff <= (oneDay * 2);
            });

            if (prev24h.length > 0) {
                activeTimeWindow = 'PREVIOUS_24H';
                return prev24h;
            } else {
                activeTimeWindow = 'OLDER';
                return [];
            }
        }
    }

    if (activeTimeWindow === 'LAST_24H') {
        const filtered = newsItems.filter(item => (now - new Date(item.createdAt)) <= oneDay);
        if (filtered.length === 0 && newsItems.length > 0) hasMore = false;
        return filtered;
    }

    if (activeTimeWindow === 'PREVIOUS_24H') {
        const filtered = newsItems.filter(item => {
            const diff = now - new Date(item.createdAt);
            return diff > oneDay && diff <= (oneDay * 2);
        });
        if (filtered.length === 0 && newsItems.length > 0) hasMore = false;
        return filtered;
    }

    return newsItems;
}

// ==========================================
// 4. DISPLAY FUNCTIONS
// ==========================================

function showLoading() {
    const loadingElement = document.getElementById('loading');
    const newsGrid = document.getElementById('newsGrid');
    if (loadingElement) loadingElement.style.display = 'block';
    if (newsGrid) newsGrid.innerHTML = '';
}

function hideLoading() {
    const loadingElement = document.getElementById('loading');
    if (loadingElement) loadingElement.style.display = 'none';
}

function showScrollLoader() {
    const newsGrid = document.getElementById('newsGrid');
    if (!document.getElementById('scroll-loader') && newsGrid) {
        const loader = document.createElement('div');
        loader.id = 'scroll-loader';
        loader.className = 'text-center';
        loader.style.padding = '20px';
        loader.innerHTML = '<i class="fa fa-spinner fa-spin fa-2x"></i> Loading more news...';
        newsGrid.parentNode.appendChild(loader);
    }
}

function hideScrollLoader() {
    const loader = document.getElementById('scroll-loader');
    if (loader) loader.remove();
}

function showError(message) {
    const newsGrid = document.getElementById('newsGrid');
    if (newsGrid) {
        newsGrid.innerHTML = `
            <div style="text-align: center; padding: 3rem; color: #e74c3c;">
                <h3>Error Loading News</h3>
                <p>${message}</p>
                <button onclick="loadNews(1)" class="btn btn-primary">Try Again</button>
            </div>`;
    }
}

function showNoNewsMessage() {
    const newsGrid = document.getElementById('newsGrid');
    if (newsGrid) {
        let msg = "No news found in the last 24 hours.";
        if (activeTimeWindow === 'PREVIOUS_24H') msg = "No news in last 24h. Showing previous 24h.";
        else if (activeTimeWindow === 'CUSTOM_DATE') msg = `No news found for ${currentFilterDate.toLocaleDateString()}.`;
        else if (activeTimeWindow === 'OLDER') msg = "No recent news found (Last 48 hours).";

        newsGrid.innerHTML = `
            <div style="text-align: center; padding: 3rem; color: #7f8c8d;">
                <h3>No News Found</h3>
                <p>${msg}</p>
                <button onclick="clearFilters()" class="btn btn-default">Show All Recent</button>
            </div>`;
    }
}

function displayNews(news, append = false) {
    const newsGrid = document.getElementById('newsGrid');
    if (!newsGrid) return;

    if (append && news.length === 0) return;

    const html = news.map(item => {
        const safeImageUrl = getSafeImageUrl(item.imageUrl);
        const authorName = item.author ? `${item.author.firstName} ${item.author.lastName}` : 'News Portal';
        const categoryName = item.category?.name || 'General';
        const newsDate = new Date(item.createdAt).toLocaleDateString();

        return `
        <div class="news-card">
            <div class="news-image-container">
                <img src="${safeImageUrl}" 
                     alt="${item.title}" 
                     class="news-image"
                     loading="lazy"
                     onerror="handleImageError(this, false)">
            </div>
            <div class="news-content">
                <span class="news-category">${categoryName}</span>
                <h3 class="news-title">${item.title || 'Untitled News'}</h3>
                <p class="news-summary">${item.summary || 'No summary available.'}</p>
                <div class="news-meta">
                    <span class="author">By ${authorName}</span>
                    <span class="date">${newsDate}</span>
                </div>
                <button onclick="viewNews(${item.newsId}, '${item.title ? item.title.replace(/'/g, "\\'") : ""}')" class="btn btn-primary read-more-btn">
                    Read Full Story
                </button>
            </div>
        </div>
        `;
    }).join('');

    if (append) {
        newsGrid.insertAdjacentHTML('beforeend', html);
    } else {
        newsGrid.innerHTML = html;
    }
}

function clearFilters() {
    const searchInput = document.getElementById('mainSearchInput');
    const categoryFilter = document.getElementById('categoryFilter');
    if (searchInput) searchInput.value = '';
    if (categoryFilter) categoryFilter.value = '';

    loadNews(1, { resetFilter: true });
}

function viewNews(newsId, title = "news") {
    if (newsId) {
        const slug = slugify(title);
        window.location.href = `news-detail.html?id=${newsId}&slug=${slug}&lang=${window.currentLang}`;
    }
}

async function loadSingleNews(newsId) {
    try {
        const url = `${API_BASE_URL}/api/news/${newsId}`;
        // Cache single news for 30 minutes
        const response = await CacheManager.fetchWithCache(url, 30 * 60 * 1000);

        if (response.ok) {
            const data = await response.json();
            trackNewsView(data);
            displaySingleNews(data);
        } else {
            document.getElementById('newsContent').innerHTML = 'Error loading article.';
        }
    } catch (e) {
        console.error(e);
    }
}

function trackNewsView(news) {
    if (!news || !news.newsId) return;
    try {
        let viewHistory = JSON.parse(localStorage.getItem('news_view_history') || '{}');
        const newsId = news.newsId.toString();

        if (!viewHistory[newsId]) {
            viewHistory[newsId] = {
                title: news.title,
                newsId: news.newsId,
                views: 0,
                lastSeen: Date.now()
            };
        }

        viewHistory[newsId].views += 1;
        viewHistory[newsId].lastSeen = Date.now();

        // Prune history to last 50 entries to save space
        const keys = Object.keys(viewHistory);
        if (keys.length > 50) {
            const sortedByDate = keys.sort((a, b) => viewHistory[b].lastSeen - viewHistory[a].lastSeen);
            const pruned = {};
            sortedByDate.slice(0, 50).forEach(k => pruned[k] = viewHistory[k]);
            viewHistory = pruned;
        }

        localStorage.setItem('news_view_history', JSON.stringify(viewHistory));
    } catch (e) {
        console.warn('Failed to track news view', e);
    }
}

function displaySingleNews(news) {
    const newsContent = document.getElementById('newsContent');
    if (!newsContent) return;

    const safeImageUrl = getSafeImageUrl(news.imageUrl, true);

    newsContent.innerHTML = `
        <article class="single-news-article">
            <header><h1>${news.title}</h1></header>
            <div class="article-featured-image">
                <img src="${safeImageUrl}" style="width:100%;" onerror="handleImageError(this,true)">
            </div>
            <div class="article-content">${news.content || ''}</div>
        </article>
    `;
}

// ==========================================
// 5. INITIALIZATION & SCROLL HANDLER
// ==========================================

function initializeNews() {
    const newsGrid = document.getElementById('newsGrid');
    const mainSearchInput = document.getElementById('mainSearchInput');

    if (newsGrid) {
        const urlParams = new URLSearchParams(window.location.search);
        const searchInputVal = mainSearchInput?.value || urlParams.get('search');
        const categoryVal = document.getElementById('categoryFilter')?.value || urlParams.get('category');

        if (searchInputVal || categoryVal) {
            if (categoryVal) activeCategory = categoryVal;
            if (searchInputVal && mainSearchInput) mainSearchInput.value = searchInputVal;
            loadNews(1);
        } else {
            // Ensure default view is shown
            toggleView(false);
        }

        mainSearchInput?.addEventListener('input', debounce(() => loadNews(1), 500));

        // Explicit Search Button in Overlay
        document.getElementById('executeSearchBtn')?.addEventListener('click', () => {
            loadNews(1);
            $('#searchOverlay').fadeOut();
        });

        // Enter key in search input
        mainSearchInput?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                loadNews(1);
                $('#searchOverlay').fadeOut();
            }
        });

        document.getElementById('categoryFilter')?.addEventListener('change', () => loadNews(1));

        window.addEventListener('scroll', debounce(() => {
            if (newsGrid.style.display === 'none') return;

            const { scrollTop, scrollHeight, clientHeight } = document.documentElement;
            if (scrollTop + clientHeight >= scrollHeight - 200) {
                if (hasMore && !isLoading) {
                    loadNews(currentPage + 1);
                }
            }
        }, 100));
    }
}

if (document.getElementById('newsContent')) {
    const newsId = new URLSearchParams(window.location.search).get('id');
    if (newsId) loadSingleNews(parseInt(newsId));
}

function injectNewsStyles() {
    if (document.querySelector('#news-enhanced-styles')) return;
    const style = document.createElement('style');
    style.id = 'news-enhanced-styles';
    style.textContent = `
        .news-image-container { height: 220px; background: #f8f9fa; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .news-image-container img { width: 100%; height: 100%; object-fit: cover; }
        .news-card { cursor: pointer; transition: transform 0.2s; margin-bottom: 30px; border: 1px solid #eee; border-radius: 8px; overflow: hidden; }
        .news-card:hover { box-shadow: 0 5px 15px rgba(0,0,0,0.1); }
        .news-content { padding: 15px; }
        .single-news-article { max-width: 800px; margin: 0 auto; padding: 2rem 1rem; }
        .cal-date { cursor: pointer; transition: background 0.2s; }
        .cal-date:hover { background: #eee; }
        .cal-selected { background-color: #e74c3c !important; color: white !important; border-radius: 5px; }
        .news-title { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-overflow: ellipsis; }

        /* Mixed Categories Styles */
        #mixedCategoriesGrid { display: flex; flex-wrap: wrap; }
        .mixed-category-card { margin-bottom: 30px; }
        .mixed-img-wrapper { width: 100%; height: 200px; overflow: hidden; border-radius: 4px; margin-bottom: 12px; }
        .mixed-img-wrapper img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.3s; }
        .mixed-img-wrapper img:hover { transform: scale(1.05); }
        .mixed-cat-label { color: #DC143C; font-weight: bold; margin-right: 8px; font-size: 16px; }
        .mixed-title { font-size: 18px; font-weight: 700; line-height: 1.4; margin: 0 0 10px 0; }
        .mixed-title a { color: #333; text-decoration: none; }
        .mixed-title a:hover { color: #DC143C; }
        .mixed-summary { font-size: 14px; color: #666; line-height: 1.5; height: 63px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; margin-bottom: 15px; }
        .mixed-footer { border-top: 1px solid #f5f5f5; padding-top: 10px; }
        .mixed-time { font-size: 12px; color: #999; }
    `;
    document.head.appendChild(style);
}

document.addEventListener('DOMContentLoaded', () => {
    injectNewsStyles();
    // Run cache cleanup on load
    if (window.CacheManager && window.CacheManager.prune) {
        window.CacheManager.prune();
    }
    initializeNews();
});


function setCategoryFilter(categoryName) {
    activeCategory = categoryName;
    loadNews(1);
    // Move window execution to top to show user the action
    $('html, body').animate({ scrollTop: $("#newsGrid").offset().top - 150 }, 500);
}

// Exports for other files
window.loadNews = loadNews;
window.viewNews = viewNews;
window.handleImageError = handleImageError;
window.clearFilters = clearFilters;
window.setCategoryFilter = setCategoryFilter;
window.CacheManager = CacheManager;
window.CookieManager = CookieManager;