// ui-interactions.js

$(document).ready(function () {
    // ==========================================
    // CONFIGURATION
    // ==========================================
    var API_BASE_URL = window.API_BASE_URL || 'https://globaltimesbd.com';
    window.API_BASE_URL = API_BASE_URL;

    // Track Website Visit
    function recordVisit() {
        const lastVisit = localStorage.getItem('last_visit_recorded');
        const now = new Date().getTime();

        // Only record one hit per session (or every 30 minutes)
        if (!lastVisit || (now - lastVisit > 30 * 60 * 1000)) {
            fetch(`${API_BASE_URL}/api/Visitors/Hit`, { method: 'POST' })
                .then(() => localStorage.setItem('last_visit_recorded', now))
                .catch(err => console.error('Visit tracking failed:', err));
        }
    }
    recordVisit();

    // ==========================================
    // 1. UTILITY FUNCTIONS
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
        // Use SEO friendly format supported by .htaccess: /news/ID/slug
        // Fallback if not on root or mod_rewrite fails: news-detail.html?id=ID
        return `news-detail.html?id=${id}&slug=${slug}&lang=${lang}`;
    }

    // ==========================================
    // 2. CATEGORY MANAGEMENT
    // ==========================================

    let allCategories = [];

    // Optimization Helper: Cached Fetch Wrapper
    async function fetchWithCache(url, expiry = 5 * 60 * 1000) { // Default 5 min cache
        if (window.CacheManager) {
            try {
                const response = await window.CacheManager.fetchWithCache(url, expiry);
                if (response.ok) return await response.json();
            } catch (e) {
                console.error("Cache fetch failed, falling back to network", e);
            }
        }
        // Fallback to jQuery if CacheManager fails or returns error
        return new Promise((resolve, reject) => {
            $.get(url, resolve).fail(reject);
        });
    }

    let bulkNewsData = {}; // Global store for pre-loaded news
    let displayedNewsIds = new Set(); // Global tracker to prevent duplicates
    let isBulkLoading = false;
    let bulkLoadPromise = null;

    // Fetch Bulk News for Home Page optimization
    async function fetchBulkHomeNews() {
        if (isBulkLoading) return bulkLoadPromise;
        isBulkLoading = true;

        bulkLoadPromise = (async () => {
            try {
                const fourDaysAgo = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString();
                const data = await fetchWithCache(`${API_BASE_URL}/api/news?pageSize=100&fromDate=${fourDaysAgo}&lang=${window.currentLang}`, 5 * 60 * 1000);
                const news = data?.news || [];

                // Group by categoryId
                bulkNewsData = {};
                news.forEach(item => {
                    const catId = item.category?.categoryId;
                    if (catId) {
                        if (!bulkNewsData[catId]) bulkNewsData[catId] = [];
                        bulkNewsData[catId].push(item);
                    }
                });
                console.log('Bulk news pre-loaded:', Object.keys(bulkNewsData).length, 'categories');
                return bulkNewsData;
            } catch (e) {
                console.error('Bulk news load failed', e);
                return {};
            } finally {
                isBulkLoading = false;
            }
        })();

        return bulkLoadPromise;
    }

    // Fetch Categories from API
    async function fetchCategories() {
        try {
            const categories = await fetchWithCache(`${API_BASE_URL}/api/categories?lang=${window.currentLang}`, 60 * 60 * 1000); // 1 hour cache
            allCategories = categories || [];

            // 1. Create the UI containers first
            populateOffCanvasMenu(allCategories);
            populateCategoryTabs(allCategories);
            populateCategorySections(allCategories);

            // 2. Start both fetches in parallel
            const bulkPromise = fetchBulkHomeNews();
            const latestPromise = fetchLatestNews();
            const mostReadPromise = fetchMostRead(); // Also fetch most read

            await Promise.all([bulkPromise, latestPromise, mostReadPromise]);

            // 3. Now fill categories after we are SURE bulk data and containers are ready
            allCategories.forEach(cat => {
                const safeCatName = cat.name.replace(/\s+/g, '-').toLowerCase();
                const containerId = `#${safeCatName}NewsGrid`;
                // If it's still showing a spinner, fill it
                if ($(containerId).find('.fa-spinner').length > 0) {
                    fetchCategoryNews(cat.categoryId, containerId);
                }
            });
        } catch (error) {
            console.error('Failed to load categories', error);
            allCategories = [];
            populateOffCanvasMenu(allCategories);
            populateCategoryTabs(allCategories);
            populateCategorySections(allCategories);
        }
    }

    // Populate Off-Canvas Menu
    function populateOffCanvasMenu(categories) {
        let menuHtml = '<li><a href="index.html">হোম</a></li>';
        categories.forEach(cat => {
            const displayName = cat.nameBn || cat.name;
            menuHtml += `<li><a href="#" data-category="${cat.name}">${displayName}</a></li>`;
        });
        $('#dynamicMenuList').html(menuHtml);

        // Add click handlers for category filtering
        // Add click handlers for category filtering
        $('#dynamicMenuList a[data-category]').on('click', function (e) {
            e.preventDefault();
            const categoryName = $(this).data('category');

            // Use setCategoryFilter to filter the main grid
            if (typeof window.setCategoryFilter === 'function') {
                window.setCategoryFilter(categoryName);
            }

            // Close the menu
            $('#offCanvasMenu').removeClass('open');
            $('.menu-overlay').fadeOut();
        });
    }

    // Populate Category Tabs
    function populateCategoryTabs(categories) {
        let tabsHtml = '';
        categories.forEach((cat, index) => {
            const displayName = cat.nameBn || cat.name;
            const activeClass = index === 0 ? '' : '';
            // Use javascript:void(0) to prevent jumping
            tabsHtml += `<li class="${activeClass}"><a href="javascript:void(0)" data-category="${cat.name}">${displayName}</a></li>`;
        });
        $('#categoryTabsList').html(tabsHtml);
    }

    // Event Delegation for Category Tabs
    $(document).on('click', '#categoryTabsList a', function (e) {
        e.preventDefault();

        // Remove active class from all
        $('#categoryTabsList li').removeClass('active');
        // Add active to parent li
        $(this).parent().addClass('active');

        const category = $(this).data('category');
        console.log('Category clicked:', category); // Debugging

        // Trigger filter
        if (typeof window.setCategoryFilter === 'function') {
            window.setCategoryFilter(category);
        } else {
            console.error("setCategoryFilter not found on window");
        }
    });

    // Populate Category Sections
    function populateCategorySections(categories) {
        let sectionsHtml = '';

        // Shared container for categories with few news items
        sectionsHtml += `
            <div class="container section-spacer" id="mixedCategoriesSection" style="display:none;">
                <div class="section-header-bd">
                    <span class="header-box"></span>
                    <h3 id="mixedCategoriesHeader">অন্যান্য খবর</h3>
                </div>
                <div class="row" id="mixedCategoriesGrid">
                    <!-- Mixed items will be appended here dynamically -->
                </div>
            </div>
        `;

        categories.forEach((cat) => {
            const displayName = cat.nameBn || cat.name;
            const safeCatName = cat.name.replace(/\s+/g, '-');
            const containerId = `${safeCatName.toLowerCase()}NewsGrid`;

            sectionsHtml += `
                <div class="container section-spacer category-loading-placeholder" id="section-${safeCatName.toLowerCase()}" style="min-height: 200px;">
                    <div class="section-header-bd">
                        <span class="header-box"></span>
                        <h3>${displayName}</h3>
                    </div>
                    <div class="row" id="${containerId}">
                        <div class="col-xs-12 text-center" style="padding: 40px;">
                            <i class="fa fa-spinner fa-spin fa-2x"></i>
                        </div>
                    </div>
                </div>
            `;
        });

        $('#dynamicCategorySections').html(sectionsHtml);

        // Load news for each category section using IntersectionObserver (Lazy Load)
        if ('IntersectionObserver' in window) {
            const observer = new IntersectionObserver((entries, observer) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const sectionId = entry.target.id;
                        const categoryId = entry.target.getAttribute('data-id');
                        const containerId = `#${sectionId.replace('section-', '')}NewsGrid`;

                        if (categoryId) {
                            // Ensure bulk data is ready before lazy-loading category
                            fetchBulkHomeNews().then(() => {
                                fetchCategoryNews(categoryId, containerId);
                            });
                            observer.unobserve(entry.target); // Load only once
                        }
                    }
                });
            }, { rootMargin: '200px' });

            categories.forEach((cat) => {
                const safeCatName = cat.name.replace(/\s+/g, '-').toLowerCase();
                const section = document.getElementById(`section-${safeCatName}`);
                if (section) {
                    section.setAttribute('data-id', cat.categoryId);
                    observer.observe(section);
                }
            });
        } else {
            // Fallback for older browsers
            categories.forEach((cat) => {
                const safeCatName = cat.name.replace(/\s+/g, '-');
                const containerId = `#${safeCatName.toLowerCase()}NewsGrid`;
                fetchCategoryNews(cat.categoryId, containerId);
            });
        }
    }

    // Scroll to category section
    function scrollToCategorySection(categoryName) {
        const containerId = `${categoryName.toLowerCase()}NewsGrid`;
        const element = $(`#${containerId}`);
        if (element.length) {
            $('html, body').animate({
                scrollTop: element.offset().top - 100
            }, 500);
        }
    }

    // Initialize categories
    fetchCategories();

    // ==========================================
    // UI Interactions
    // ==========================================

    // Off-Canvas Menu Toggle
    $('#menuBtn').on('click', function () {
        $('#offCanvasMenu').addClass('open');
        $('.menu-overlay').fadeIn();
    });

    $('.close-btn, .menu-overlay').on('click', function () {
        $('#offCanvasMenu').removeClass('open');
        $('.menu-overlay').fadeOut();
    });

    // Search Overlay Toggle
    $('#searchBtn').on('click', function () {
        $('#searchOverlay').fadeIn().css('display', 'flex');
        $('#mainSearchInput').focus();
    });

    $('.close-search').on('click', function () {
        $('#searchOverlay').fadeOut();
    });

    // About Developer Toggle
    window.toggleAboutDev = function () {
        const overlay = $('#aboutDevOverlay');
        if (overlay.length) {
            overlay.toggleClass('open');
            if (overlay.hasClass('open')) {
                $('body').css('overflow', 'hidden');
                // Initialize modern scroll reveal
                initPortFolioReveal();
            } else {
                $('body').css('overflow', '');
                // Reset animations for next time
                $('.dev-section, .contact-info-dev').removeClass('revealed');
            }
        }
    };

    function initPortFolioReveal() {
        const sections = document.querySelectorAll('.dev-section, .contact-info-dev');
        const overlay = document.querySelector('.about-developer-overlay');

        const observerOptions = {
            root: overlay,
            threshold: 0.1
        };

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('revealed');
                }
            });
        }, observerOptions);

        sections.forEach(section => observer.observe(section));
    }

    // Initialize Language Text on Toggle Button
    function updateLangButton() {
        const lang = window.currentLang;
        if (lang === 'bn') {
            $('#langToggle').text('English');
            $('body').removeClass('english-lang').addClass('bengali-lang');
        } else {
            $('#langToggle').text('বাংলা');
            $('body').removeClass('bengali-lang').addClass('english-lang');
        }
    }

    // Static Translations
    const staticTranslations = {
        'bn': {
            'home': 'হোম',
            'latest': 'সর্বশেষ',
            'popular': 'জনপ্রিয়',
            'discussed': 'আলোচিত',
            'most_read': 'সর্বাধিক পঠিত',
            'photo': 'ছবি',
            'video': 'ভিডিও',
            'ticker': 'শিরোনাম',
            'search_placeholder': 'কী খুঁজতে চান? লিখুন...',
            'search_btn': 'অনুসন্ধান',
            'poll': 'জনমত জরিপ',
            // Footer Translations
            'Contact Information': 'যোগাযোগের তথ্য',
            'Editor & Publisher': 'সম্পাদক ও প্রকাশক',
            'News Email': 'খবর',
            'Address': 'ঠিকানা',
            'Quick Links': 'দ্রুত লিঙ্ক',
            'politics': 'রাজনীতি',
            'business': 'ব্যবসা',
            'technology': 'প্রযুক্তি',
            'sports': 'খেলাধুলা',
            'entertainment': 'বিনোদন',
            'Legal': 'আইনগত',
            'privacy_policy': 'গোপনীয়তা নীতি',
            'terms_of_service': 'সেবার শর্তাবলী',
            'cookie_policy': 'কুকি নীতি',
            'contact': 'যোগাযোগ',
            'Newsletter': 'নিউজলেটার',
            'newsletter_desc': 'আপনার ইনবক্সে সর্বশেষ খবর পান।',
            'your_email': 'আপনার ইমেল ঠিকানা',
            'subscribe': 'সাবস্ক্রাইব করুন',
            'all_rights_reserved': 'সব অধিকার সংরক্ষিত।',
            'independent_journalism': 'একটি সচেতন সমাজের জন্য স্বাধীন সাংবাদিকতা'
        },
        'en': {
            'home': 'Home',
            'latest': 'Latest',
            'popular': 'Popular',
            'discussed': 'Discussed',
            'most_read': 'Most Read',
            'photo': 'Photos',
            'video': 'Videos',
            'ticker': 'Headlines',
            'search_placeholder': 'Search news...',
            'search_btn': 'Search',
            'poll': 'Opinion Poll',
            // Footer Translations
            'Contact Information': 'Contact Information',
            'Editor & Publisher': 'Editor & Publisher',
            'News Email': 'News Email',
            'Address': 'Address',
            'Quick Links': 'Quick Links',
            'politics': 'Politics',
            'business': 'Business',
            'technology': 'Technology',
            'sports': 'Sports',
            'entertainment': 'Entertainment',
            'Legal': 'Legal',
            'privacy_policy': 'Privacy Policy',
            'terms_of_service': 'Terms of Service',
            'cookie_policy': 'Cookie Policy',
            'contact': 'Contact',
            'Newsletter': 'Newsletter',
            'newsletter_desc': 'Get latest news delivered to your inbox.',
            'your_email': 'Your email address',
            'subscribe': 'Subscribe',
            'all_rights_reserved': 'All rights reserved.',
            'independent_journalism': 'Independent journalism for a conscious society'
        }
    };

    function applyStaticTranslations() {
        const lang = window.currentLang;
        const t = staticTranslations[lang];

        // Update various labels
        $('.ticker-label').text(t.ticker);
        $('.section-header-small h4:contains("সর্বশেষ"), .section-header-small h4:contains("Latest")').text(t.latest);
        $('.most-read-section h4').text(t.most_read);
        $('.section-header-with-bar h3:contains("ছবি"), .section-header-with-bar h3:contains("Photos")').html(`<span class="red-bar">|</span> ${t.photo}`);
        $('.section-header-with-bar h3:contains("ভিডিও"), .section-header-with-bar h3:contains("Videos")').html(`<span class="red-bar">|</span> ${t.video}`);
        $('.poll-header h4').text(t.poll);
        $('#mainSearchInput').attr('placeholder', t.search_placeholder);
        $('.search-container button').html(`<i class="fa fa-search"></i> ${t.search_btn}`);

        // Tab labels
        $('a[href="#tab-latest"]').text(t.latest);
        $('a[href="#tab-popular"]').text(t.popular);
        $('a[href="#tab-discussed"]').text(t.discussed);

        // Generic data-i18n handler for Footer and other elements
        $('[data-i18n]').each(function () {
            const key = $(this).attr('data-i18n');
            if (t[key]) {
                // Determine if we should set text or html (if icon exists, we might want to preserve it?
                // but the footer uses text inside <a> with <i>.
                // The HTML structure is <li><a ...><i ...></i> Text</a></li>
                // If data-i18n is on <a>, .text() will wipe the <i>.
                // In index.html: <a ... data-i18n="politics"><i class="fa ..."></i> রাজনীতি</a>
                // So we need to be careful.

                if ($(this).children().length > 0) {
                    // Has children (like icons), replace only text node
                    $(this).contents().filter(function () {
                        return this.nodeType === 3; // Text node
                    }).replaceWith(' ' + t[key]);
                } else {
                    $(this).text(t[key]);
                }
            }
        });

        $('[data-i18n-placeholder]').each(function () {
            const key = $(this).attr('data-i18n-placeholder');
            if (t[key]) {
                $(this).attr('placeholder', t[key]);
            }
        });
    }

    updateLangButton();
    applyStaticTranslations();

    // Language Toggle
    $('#langToggle').on('click', function () {
        // Get current language, defaulting to 'bn'
        const currentLang = window.currentLang || 'bn';
        const newLang = currentLang === 'bn' ? 'en' : 'bn';

        localStorage.setItem('selectedLang', newLang);
        window.currentLang = newLang;

        // Reload page to apply language to all API calls and static elements
        location.reload();
    });

    // ==========================================
    // Utility: Bangla Date & Calendar
    // ==========================================

    function getBengaliEraDate(date = new Date()) {
        const monthsBn = ["বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন", "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র"];
        const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

        let day = date.getDate();
        let month = date.getMonth();
        let year = date.getFullYear();

        // 1432 BS starts April 14, 2025
        let bYear = year - 593;
        if (month < 3 || (month === 3 && day < 14)) {
            bYear -= 1;
        }

        // Days since April 14 (Boishakh 1)
        const start = new Date(year, 3, 14);
        if (date < start) start.setFullYear(year - 1);

        let diff = Math.floor((date - start) / (1000 * 60 * 60 * 24));
        let bMonth = 0;
        let bDay = diff + 1;

        // Bangla Academy Modern Rules (Post-1426)
        const days = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 30];
        const isLeap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
        if (isLeap) days[10] = 31; // Falgun

        for (let i = 0; i < 12; i++) {
            if (bDay <= days[i]) {
                bMonth = i;
                break;
            }
            bDay -= days[i];
        }

        const toBn = (num) => num.toString().split('').map(d => banglaDigits[d]).join('');
        return `${toBn(bDay)} ${monthsBn[bMonth]} ${toBn(bYear)} বঙ্গাব্দ`;
    }

    function getLocalizedDate() {
        const lang = window.currentLang;
        const monthsBn = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
        const monthsEn = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        const daysBn = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];
        const daysEn = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

        const now = new Date();
        if (lang === 'bn') {
            const dayName = daysBn[now.getDay()];
            const day = now.getDate().toString().split('').map(d => banglaDigits[d]).join('');
            const month = monthsBn[now.getMonth()];
            const year = now.getFullYear().toString().split('').map(d => banglaDigits[d]).join('');

            const gregorianBn = `${dayName}, ${day} ${month} ${year}`;
            const traditionalBn = getBengaliEraDate(now);

            return `${gregorianBn} | ${traditionalBn}`;
        } else {
            const dayName = daysEn[now.getDay()];
            const day = now.getDate();
            const month = monthsEn[now.getMonth()];
            const year = now.getFullYear();
            return `${dayName}, ${month} ${day}, ${year}`;
        }
    }

    $('#banglaDate').html('<i class="fa fa-calendar"></i> ' + getLocalizedDate());

    // Stateful Calendar Generation
    let currentCalDate = new Date();

    function generateCalendar(targetDate) {
        if (!targetDate) targetDate = new Date();
        currentCalDate = new Date(targetDate); // Update state

        const year = targetDate.getFullYear();
        const month = targetDate.getMonth();

        const firstDay = new Date(year, month, 1).getDay() + 1;
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        let html = '';
        // Let's assume Saturday Start index 0
        const startDayIndex = (new Date(year, month, 1).getDay() + 1) % 7;

        // Empty slots
        for (let i = 0; i < startDayIndex; i++) {
            html += `<div></div>`;
        }

        // Days
        const lang = window.currentLang;
        const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
        const now = new Date();
        const isCurrentMonth = (now.getMonth() === month && now.getFullYear() === year);
        const today = now.getDate();

        for (let i = 1; i <= daysInMonth; i++) {
            let className = 'cal-date';
            if (isCurrentMonth && i === today) className += ' cal-today';

            // Construct ISO date string for query
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
            const displayNum = lang === 'bn' ? i.toString().split('').map(d => banglaDigits[d]).join('') : i;

            html += `<div class="${className}" data-date="${dateStr}">${displayNum}</div>`;
        }

        $('#floatingCalendarGrid').html(html);

        // Click Handler for Calendar Dates
        $('.cal-date').on('click', function () {
            const date = $(this).data('date');

            // Visual feedback
            $('.cal-date').removeClass('cal-selected');
            $(this).addClass('cal-selected');

            console.log("Loading news for date:", date);

            // Scroll to news grid if not visible
            $('html, body').animate({
                scrollTop: $("#newsGrid, #heroNews").offset().top - 100
            }, 500);

            // Trigger loadNews with specific date
            if (window.loadNews) {
                window.loadNews(1, { date: date });
            }
        });

        // Update Month Labels
        const monthsBn = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
        const monthsEn = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        const daysBn = ["শনি", "রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র"];
        const daysEn = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];

        if (lang === 'bn') {
            const banglaYear = year.toString().split('').map(d => banglaDigits[d]).join('');
            const displayStr = `${monthsBn[month]} ${banglaYear}`;
            $('#floatingCalTitle').text(displayStr);
            $('#calMonthYearDisplay').text(displayStr);

            // Update day headers if they exist/are visible
            const dayHeaders = $('.cal-days div');
            if (dayHeaders.length === 7) {
                dayHeaders.each(function (index) {
                    $(this).text(daysBn[index]);
                });
            }
        } else {
            const displayStr = `${monthsEn[month]} ${year}`;
            $('#floatingCalTitle').text(displayStr);
            $('#calMonthYearDisplay').text(displayStr);

            const dayHeaders = $('.cal-days div');
            if (dayHeaders.length === 7) {
                dayHeaders.each(function (index) {
                    $(this).text(daysEn[index]);
                });
            }
        }
    }

    // Calendar Navigation & Toggle Logic
    function initCalendarControls() {
        $('#prevMonthBtn').on('click', function () {
            const newDate = new Date(currentCalDate.getFullYear(), currentCalDate.getMonth() - 1, 1);
            generateCalendar(newDate);
        });

        $('#nextMonthBtn').on('click', function () {
            const newDate = new Date(currentCalDate.getFullYear(), currentCalDate.getMonth() + 1, 1);
            generateCalendar(newDate);
        });

        $('#floatingCalToggle').on('click', function () {
            const widget = $('#floatingCalendar');
            widget.toggleClass('minimized');

            const icon = $(this).find('.toggle-icon i');
            if (widget.hasClass('minimized')) {
                icon.removeClass('fa-chevron-down').addClass('fa-chevron-up');
            } else {
                icon.removeClass('fa-chevron-up').addClass('fa-chevron-down');
            }
        });
    }

    generateCalendar(new Date());
    initCalendarControls();

    // Update bubble icon with current date
    function updateBubbleDate() {
        const now = new Date();
        const lang = window.currentLang;
        const monthsShortEn = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
        const monthsShortBn = ["জানু", "ফেব্রু", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টে", "অক্টো", "নভেম্বর", "ডিসেম্বর"];
        const banglaDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

        const monthShort = lang === 'bn' ? monthsShortBn[now.getMonth()] : monthsShortEn[now.getMonth()];
        const date = now.getDate();
        const dateStr = lang === 'bn' ? date.toString().split('').map(d => banglaDigits[d]).join('') : date;

        $('.cal-icon-header').text(monthShort);
        $('#bubbleDate').text(dateStr);
    }

    updateBubbleDate();

    // ==========================================
    // Data Loading (Reusing existing API)
    // ==========================================

    const IMAGE_PLACEHOLDER = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUwIiBoZWlnaHQ9IjE1MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KICA8cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjZTBlMGUwIi8+CiAgPHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNCIgZmlsbD0iIzk5OTk5OSIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZHk9Ii4zZW0iPk5ldyBJbWFnZTwvdGV4dD4KPC9zdmc+';

    function getSafeImage(url) {
        if (!url || url === 'null' || url.trim() === '') return IMAGE_PLACEHOLDER;
        if (url.startsWith('data:')) return url;
        if (url.startsWith('http')) return url;

        // Remove leading slashes
        url = url.replace(/^\/+/, '');

        // If it already contains Uploads, just prepend the base URL
        if (url.toLowerCase().includes('uploads/')) {
            return API_BASE_URL + '/' + url;
        }

        // Otherwise assume it's in Uploads/Images
        return API_BASE_URL + '/Uploads/Images/' + url;
    }

    // Handle Carousel Image Failures (likely deleted news)
    window.handleCarouselImageError = function (img, newsId) {
        console.warn('Carousel image failed for news:', newsId);
        const $item = $(img).closest('.item');
        const $carousel = $('#photoCarousel');

        // 1. Hide the slide immediately
        $item.remove();

        // 2. Clear cache to force refresh on next load
        if (window.CacheManager) {
            // Clear general news cache since we don't know the exact URL that lead here
            window.CacheManager.clear();
            console.log('Cache cleared due to broken gallery image.');
        }

        // 3. Re-trigger active state if we removed the active item
        if ($item.hasClass('active')) {
            const $next = $carousel.find('.item').first();
            $next.addClass('active');
            $carousel.carousel('next');
        }

        // 4. Update indicators
        const $indicators = $carousel.find('.carousel-indicators li');
        $indicators.last().remove();
        $indicators.each((i, el) => $(el).attr('data-slide-to', i));
    };

    // 1. Fetch Latest News for Ticker & Recent List
    // 1. Fetch Latest News for Ticker & Recent List
    async function fetchLatestNews() {
        try {
            const data = await fetchWithCache(`${API_BASE_URL}/api/news?page=1&pageSize=10&lang=${window.currentLang}`, 2 * 60 * 1000); // 2 min cache
            const news = data?.news || [];

            // Populate Ticker
            const tickerContent = news.slice(0, 5).map(item =>
                `<span class="ticker-item"><a href="${getNewsUrl(item)}">${item.title}</a></span>`
            ).join('');
            $('.ticker-scroll').html(tickerContent);

            // Populate Recent List
            const recentListHtml = news.slice(0, 6).map(item => `
                <div class="news-item-small">
                    <img src="${getSafeImage(item.imageUrl)}" class="news-thumb-small" loading="lazy" onerror="this.src='${IMAGE_PLACEHOLDER}'">
                    <a href="${getNewsUrl(item)}">
                        <h5 class="news-title-small">${item.title}</h5>
                    </a>
                </div>
            `).join('');
            $('#recentNewsList').html(recentListHtml);

            // Featured Hero
            if (news.length > 0) {
                const hero = news[0];
                displayedNewsIds.add(hero.newsId); // Track hero
                const heroHtml = `
                    <a href="${getNewsUrl(hero)}">
                        <img src="${getSafeImage(hero.imageUrl)}" alt="${hero.title}" loading="lazy">
                        <h3 class="hero-title">${hero.title}</h3>
                    </a>
                    <p class="hero-excerpt">${hero.summary || ''}</p>
                `;
                $('#heroNews').html(heroHtml);
            }

            // Sub Grid
            const subGridHtml = news.slice(1, 5).map(item => {
                displayedNewsIds.add(item.newsId); // Track subgrid
                return `
                <div class="col-sm-6">
                    <div class="sub-news-card">
                        <a href="${getNewsUrl(item)}">
                            <img src="${getSafeImage(item.imageUrl)}" alt="${item.title}" loading="lazy">
                            <h5 class="sub-news-title">${item.title}</h5>
                        </a>
                    </div>
                </div>
            `;
            }).join('');
            $('#subGridNews').html(subGridHtml);
        } catch (e) { console.error('Latest news error', e); }
    }

    // 2. Fetch Most Read
    async function fetchMostRead() {
        try {
            // 1. Get Locally Popular News (Personalized)
            let localPopular = [];
            try {
                const history = JSON.parse(localStorage.getItem('news_view_history') || '{}');
                localPopular = Object.values(history)
                    .filter(item => item.views >= 3)
                    .sort((a, b) => b.views - a.views)
                    .slice(0, 6);
            } catch (e) { console.warn('Local history error'); }

            // 2. Fetch Global Popular News as fallback/supplement
            const data = await fetchWithCache(`${API_BASE_URL}/api/news?page=1&pageSize=15&lang=${window.currentLang}`, 15 * 60 * 1000);
            const globalNews = data?.news || [];

            // Combine and unique
            let combined = [...localPopular];
            globalNews.forEach(item => {
                if (combined.length < 6 && !combined.find(p => p.newsId === item.newsId)) {
                    combined.push({
                        newsId: item.newsId,
                        title: item.title
                    });
                }
            });

            // 3. Render 6 news total
            const listHtml = combined.slice(0, 6).map((item, index) => `
                <li>
                    <a href="${getNewsUrl(item)}">${item.title}</a>
                </li>
            `).join('');

            $('#mostReadList').html(listHtml || '<li class="text-center">No news available</li>');
        } catch (e) {
            console.error('Most read error', e);
        }
    }

    // 3. Populate Category Sections - Persistent 24h Window Logic
    function fetchCategoryNews(categoryId, containerId, initialLimit = 9) {
        let currentPage = 1;
        let isLoading = false;
        let hasMore = true;
        let activeWindow = 'ALL';
        const sectionId = containerId.replace('#', '').replace('NewsGrid', '');
        const safeCatName = sectionId;

        function loadNewsBatch(page, limit, append = false) {
            if (isLoading || !hasMore) return;

            // Check for pre-loaded data (Page 1 only)
            if (page === 1 && !append && bulkNewsData[categoryId]) {
                let preLoadedNews = bulkNewsData[categoryId];

                // DE-DUPLICATION: Filter out items already shown in Hero/Subgrid
                preLoadedNews = preLoadedNews.filter(item => !displayedNewsIds.has(item.newsId));

                if (preLoadedNews.length > 0) {
                    processNewsData({
                        news: preLoadedNews,
                        pagination: { totalPages: preLoadedNews.length >= limit ? 2 : 1 }
                    });
                    return;
                }
            }

            isLoading = true;
            const url = `${API_BASE_URL}/api/news/category/${categoryId}?page=${page}&pageSize=${limit}&lang=${window.currentLang}`;

            if (append) {
                $(containerId).append('<div class="col-xs-12 text-center loader-indicator"><i class="fa fa-spinner fa-spin"></i> Loading more...</div>');
            }

            if (page === 1) {
                fetchWithCache(url, 10 * 60 * 1000)
                    .then(data => processNewsData(data))
                    .catch(() => {
                        isLoading = false;
                        $('.loader-indicator').remove();
                    });
            } else {
                $.get(url, function (data) {
                    processNewsData(data);
                }).fail(() => {
                    isLoading = false;
                    $('.loader-indicator').remove();
                });
            }

            function processNewsData(data) {
                if (!data) return;
                let news = data.news || [];
                const now = new Date();
                // 1. Determine Window (Page 1 Only) - UPDATED: Only show news from last 4 days (96 hours)
                const fourDaysInMs = 4 * 24 * 60 * 60 * 1000;
                const originalCount = news.length;

                // Filter news by 4-day window
                news = news.filter(item => (now - new Date(item.createdAt)) <= fourDaysInMs);

                // If we filtered some items and now have less than the original batch, 
                // or if the filtered list is empty but we received records, 
                // it means we've hit the boundary of the 4-day window.
                if (news.length < originalCount) {
                    hasMore = false;
                }

                // DE-DUPLICATION: Filter out items already shown on page
                news = news.filter(item => !displayedNewsIds.has(item.newsId));

                if (news.length === 0 && page === 1) {
                    $(`#section-${safeCatName}`).remove();
                    hasMore = false;
                    $('.loader-indicator').remove();
                    isLoading = false;
                    return;
                }

                // Add to tracker
                news.forEach(item => displayedNewsIds.add(item.newsId));

                // CASE 1: Few News Items (< 4) - Group into Mixed Section
                if (news.length < 4 && page === 1) {
                    $(`#section-${safeCatName}`).remove();
                    $('#mixedCategoriesSection').show();

                    let mixedHtml = '';
                    news.forEach(item => {
                        const catName = item.category?.nameBn || item.category?.name || '';
                        mixedHtml += `
                            <div class="col-md-3 col-sm-6 mixed-category-card">
                                <a href="${getNewsUrl(item)}">
                                    <div class="mixed-img-wrapper">
                                        <img src="${getSafeImage(item.imageUrl)}" alt="${item.title}" onerror="this.src='${IMAGE_PLACEHOLDER}'">
                                    </div>
                                </a>
                                <h4 class="mixed-title">
                                    <span class="mixed-cat-label">${catName}</span>
                                    <a href="${getNewsUrl(item)}">${item.title}</a>
                                </h4>
                                <p class="mixed-summary">${item.summary ? item.summary.substring(0, 100) + '...' : ''}</p>
                                <div class="mixed-footer">
                                    <span class="mixed-time">${item.timeAgo || new Date(item.createdAt).toLocaleTimeString()}</span>
                                </div>
                            </div>
                        `;
                    });
                    $('#mixedCategoriesGrid').append(mixedHtml);
                    isLoading = false;
                    return;
                }

                // Show Section and Cleanup Placeholders
                $(`#section-${safeCatName}`).css('min-height', '').removeClass('category-loading-placeholder');

                let gridHtml = '';

                // If appending
                if (append) {
                    news.forEach(item => {
                        gridHtml += `
                            <div class="col-md-4 col-sm-6 news-scroll-item">
                                <div class="news-list-item">
                                     <div class="list-img-thumb">
                                        <a href="${getNewsUrl(item)}">
                                            <img src="${getSafeImage(item.imageUrl)}" loading="lazy" alt="${item.title}" onerror="this.src='${IMAGE_PLACEHOLDER}'">
                                        </a>
                                     </div>
                                     <div class="list-content">
                                         <h5 class="list-title"><a href="${getNewsUrl(item)}">${item.title}</a></h5>
                                         <small class="text-muted"><i class="fa fa-clock-o"></i> ${item.timeAgo || new Date(item.createdAt).toLocaleDateString()}</small>
                                     </div>
                                </div>
                            </div>
                        `;
                    });
                    $('.loader-indicator').remove();
                    $(containerId).append(gridHtml);
                } else {
                    // Complex Newspaper Layout (3+ news items)
                    if (news.length > 0) {
                        const hero = news[0];
                        gridHtml += `
                            <div class="col-md-6 col-sm-12">
                                <div class="news-hero-card">
                                     <a href="${getNewsUrl(hero)}">
                                        <div class="hero-img-container">
                                            <img src="${getSafeImage(hero.imageUrl)}" loading="lazy" alt="${hero.title}" onerror="this.src='${IMAGE_PLACEHOLDER}'">
                                        </div>
                                     </a>
                                     <h2 class="hero-title"><a href="${getNewsUrl(hero)}">${hero.title}</a></h2>
                                     <p class="hero-description">${hero.summary ? hero.summary.substring(0, 180) + '...' : ''}</p>
                                </div>
                            </div>
                        `;
                    }

                    if (news.length > 1) {
                        gridHtml += '<div class="col-md-3 col-sm-6">';
                        news.slice(1, 3).forEach(item => {
                            gridHtml += `
                                <div class="news-secondary-card">
                                     <a href="${getNewsUrl(item)}">
                                        <div class="secondary-img-container">
                                            <img src="${getSafeImage(item.imageUrl)}" loading="lazy" alt="${item.title}" onerror="this.src='${IMAGE_PLACEHOLDER}'">
                                        </div>
                                     </a>
                                     <h4 class="secondary-title"><a href="${getNewsUrl(item)}">${item.title}</a></h4>
                                </div>
                            `;
                        });
                        gridHtml += '</div>';
                    }

                    if (news.length > 3) {
                        gridHtml += '<div class="col-md-3 col-sm-6">';
                        news.slice(3, 9).forEach(item => {
                            gridHtml += `
                                <div class="news-list-item">
                                     <div class="list-img-thumb">
                                        <a href="${getNewsUrl(item)}">
                                            <img src="${getSafeImage(item.imageUrl)}" loading="lazy" alt="${item.title}" onerror="this.src='${IMAGE_PLACEHOLDER}'">
                                        </a>
                                     </div>
                                     <div class="list-content">
                                         <h5 class="list-title"><a href="${getNewsUrl(item)}">${item.title}</a></h5>
                                         <small class="text-muted">${item.timeAgo || new Date(item.createdAt).toLocaleDateString()}</small>
                                     </div>
                                </div>
                            `;
                        });
                        gridHtml += '</div>';
                    }

                    $(containerId).html(gridHtml);
                }

                isLoading = false;
                if (data.pagination && currentPage >= data.pagination.totalPages) {
                    hasMore = false;
                }
            }
        }

        loadNewsBatch(currentPage, initialLimit);

        $(window).on('scroll', function () {
            if (!hasMore) return;
            const section = $(`#section-${safeCatName}`);
            if (section.length === 0 || !section.is(':visible')) return;
            const rect = section[0].getBoundingClientRect();
            const isInView = (rect.bottom <= (window.innerHeight + 200));
            if (isInView && !isLoading) {
                currentPage++;
                loadNewsBatch(currentPage, 6, true);
            }
        });
    }

    // 4. Populate Photo Gallery (Carousel)
    // 4. Populate Photo Gallery (Carousel)
    async function fetchPhotoGallery() {
        try {
            const data = await fetchWithCache(`${API_BASE_URL}/api/news?page=1&pageSize=20&lang=${window.currentLang}`, 30 * 60 * 1000);
            const news = data?.news || [];
            const photoNews = news.filter(item => item.imageUrl && item.imageUrl.trim() !== '').slice(0, 5);

            if (photoNews.length === 0) {
                $('#photoCarouselInner').html('<div class="item active"><div class="text-center" style="padding: 50px;">No photos available</div></div>');
                return;
            }

            const slidesHtml = photoNews.map((item, index) => `
                <div class="item ${index === 0 ? 'active' : ''}">
                    <a href="${getNewsUrl(item)}">
                        <img src="${getSafeImage(item.imageUrl)}" 
                             alt="${item.title}" 
                             style="width:100%; height:360px; object-fit:cover;"
                             onerror="handleCarouselImageError(this, ${item.newsId})">
                    </a>
                </div>
            `).join('');

            const indicatorsHtml = photoNews.map((_, index) =>
                `<li data-target="#photoCarousel" data-slide-to="${index}" class="${index === 0 ? 'active' : ''}"></li>`
            ).join('');

            $('#photoCarouselInner').html(slidesHtml);
            $('#photoCarousel .carousel-indicators').html(indicatorsHtml);
        } catch (e) {
            console.error('Photo gallery error', e);
        }
    }

    // 5. Populate Video News Section
    // 5. Populate Video News Section
    async function fetchVideoNews() {
        try {
            const data = await fetchWithCache(`${API_BASE_URL}/api/news?page=1&pageSize=50&lang=${window.currentLang}`, 30 * 60 * 1000);
            const news = data?.news || [];
            const videoNews = news.filter(item => item.videoUrl && item.videoUrl.trim() !== '').slice(0, 2);

            if (videoNews.length === 0) {
                $('#videoNewsRow').html('<div class="col-xs-12 text-center">No videos available</div>');
                return;
            }

            const videoHtml = videoNews.map(item => {
                const videoId = extractYouTubeId(item.videoUrl);
                const thumbUrl = videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : getSafeImage(item.imageUrl);

                return `
                <div class="col-sm-6">
                    <div class="video-card" onclick="window.location.href='${getNewsUrl(item)}'">
                        <div class="video-thumb">
                            <img src="${thumbUrl}" class="img-responsive" onerror="this.src='${IMAGE_PLACEHOLDER}'">
                            <div class="play-icon"><i class="fa fa-play-circle"></i></div>
                        </div>
                        <h5>${item.title}</h5>
                    </div>
                </div>
                `;
            }).join('');

            $('#videoNewsRow').html(videoHtml);
        } catch (e) { console.error('Video news error', e); }
    }

    function extractYouTubeId(url) {
        if (!url) return null;
        const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
        const match = url.match(regExp);
        return (match && match[2].length === 11) ? match[2] : null;
    }

    // 6. Populate Tabbed Content (Latest, Popular, Discussed)
    // 6. Populate Tabbed Content (Latest, Popular, Discussed)
    function fetchTabbedNews() {
        // Latest (Page 1)
        fetchWithCache(`${API_BASE_URL}/api/news?page=1&pageSize=5&lang=${window.currentLang}`, 2 * 60 * 1000).then(data => {
            const news = data?.news || [];
            const listHtml = news.map(item => `
                <li><a href="${getNewsUrl(item)}">${item.title}</a></li>
            `).join('');
            $('#latest-news-tab-list').html(listHtml || '<li class="text-center">No news available</li>');
        });

        // Popular (Page 2 - simulated)
        fetchWithCache(`${API_BASE_URL}/api/news?page=2&pageSize=5&lang=${window.currentLang}`, 15 * 60 * 1000).then(data => {
            const news = data?.news || [];
            const listHtml = news.map(item => `
                <li><a href="${getNewsUrl(item)}">${item.title}</a></li>
            `).join('');
            $('#popular-news-tab-list').html(listHtml || '<li class="text-center">No news available</li>');
        });

        // Discussed (Page 3 - simulated)
        fetchWithCache(`${API_BASE_URL}/api/news?page=3&pageSize=5&lang=${window.currentLang}`, 15 * 60 * 1000).then(data => {
            const news = data?.news || [];
            const listHtml = news.map(item => `
                <li><a href="${getNewsUrl(item)}">${item.title}</a></li>
            `).join('');
            $('#discussed-news-tab-list').html(listHtml || '<li class="text-center">No news available</li>');
        });
    }

    // 7. Fetch Previous News (Accumulate at least 15-20 items)
    // Logic: Start looking from [24h ago]. Iterate through 72h windows.
    // Accumulate news until we have at least 15 items or exhaust data.
    function fetchPreviousNews() {
        $.get(`${API_BASE_URL}/api/news?page=1&pageSize=300&lang=${window.currentLang}`, function (data) {
            const news = data.news || [];
            if (news.length === 0) {
                $('#previous48hNews').hide();
                return;
            }

            const now = new Date();
            const oneDay = 24 * 60 * 60 * 1000;
            const windowSize = 72 * 60 * 60 * 1000;

            let currentStart = oneDay; // Starts after 24h
            let allFoundNews = [];
            let windowIndex = 0;
            const minRequired = 15;

            // Loop through windows until we find enough news or go too far back (limit 15 iterations)
            while (windowIndex < 15 && allFoundNews.length < minRequired) {
                const currentEnd = currentStart + windowSize;

                // Filter news in current window
                const batch = news.filter(item => {
                    const diff = now - new Date(item.createdAt);
                    return diff > currentStart && diff <= currentEnd;
                });

                if (batch.length > 0) {
                    allFoundNews = allFoundNews.concat(batch);
                }

                // Prepare for next iteration
                currentStart += windowSize;
                windowIndex++;
            }

            if (allFoundNews.length === 0) {
                $('#previous48hList').html('<li class="text-muted">বিগত দিনগুলোতে কোনো খবর পাওয়া যায়নি।</li>');
                $('#previous48hNews').show();
                return;
            }

            // Update header: If we went beyond the first window (meaning we needed older news), make title generic.
            // If we only used the first window (windowIndex === 1 after loop), it's strictly "Previous 72h".
            if (windowIndex > 1) {
                $('#previous48hNews .section-header-red h4').text(`বিগত দিনের খবর (সংগৃহীত)`);
            } else {
                $('#previous48hNews .section-header-red h4').text(`বিগত ৭২ ঘণ্টার খবর (সর্বশেষ ২৪ ঘণ্টা ব্যতীত)`);
            }

            // Limit to max 30 if we somehow got too many in the last batch, but "at least 15-20" implies showing them is fine.
            // Let's safe slice to 20-30 to avoid huge lists.
            const displayNews = allFoundNews.slice(0, 30);

            const listHtml = displayNews.map(item => `
                <li>
                    <a href="${getNewsUrl(item)}" class="prev-news-link">
                        <div class="prev-news-thumb">
                            <img src="${getSafeImage(item.imageUrl)}" loading="lazy" alt="${item.title}" onerror="this.src='${IMAGE_PLACEHOLDER}'">
                        </div>
                        <span class="prev-news-title">${item.title}</span>
                    </a>
                </li>
            `).join('');

            $('#previous48hList').html(listHtml);
            $('#previous48hNews').show();
        }).fail(() => {
            console.log('Failed to load previous news list');
            $('#previous48hNews').hide();
        });
    }

    // Init
    // Priority Loading: First Categories, Latest News, and Photos immediately
    Promise.all([
        fetchCategories(),
        fetchLatestNews(),
        fetchPhotoGallery()
    ]).then(() => {
        // Secondary priority
        setTimeout(() => {
            fetchMostRead();
            fetchVideoNews();
            fetchTabbedNews();

            // Low priority: Previous news (heavy load)
            setTimeout(fetchPreviousNews, 2000);
        }, 100);
    });
});


// ==========================================
// Footer & Utility Interactions
// ==========================================

window.handleFooterLink = function (socialName) {
    if (socialName === 'Facebook') return;
    if (socialName === 'YouTube') return;
    // Prevent default for empty links if needed, but handled by onclick
    // alert(socialName + ' coming soon!');
};

window.subscribeNewsletterFooter = function () {
    const emailInput = document.getElementById('footerNewsletterEmail');
    if (!emailInput) return;
    const email = emailInput.value;

    const lang = window.currentLang || 'bn';

    if (!email || !email.includes('@')) {
        alert(lang === 'bn' ? 'অনুগ্রহ করে একটি সঠিক ইমেল ঠিকানা দিন' : 'Please enter a valid email address');
        return;
    }

    const button = document.querySelector('.newsletter-form-footer .btn');
    if (button) {
        const originalText = button.innerHTML;
        const successText = lang === 'bn' ? 'সাবস্ক্রাইব করা হয়েছে!' : 'Subscribed!';

        button.innerHTML = '<i class="fa fa-check"></i> ' + successText;
        button.disabled = true;

        setTimeout(() => {
            button.innerHTML = originalText;
            button.disabled = false;
            emailInput.value = '';
        }, 2000);
    }
};

window.scrollToTop = function () {
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

// Back to Top Button Visibility
$(window).on('scroll', function () {
    const backToTopBtn = $('#backToTop');
    if ($(this).scrollTop() > 300) {
        backToTopBtn.addClass('visible');
        backToTopBtn.css('display', 'flex');
    } else {
        backToTopBtn.removeClass('visible');
        backToTopBtn.css('display', 'none');
    }
});

