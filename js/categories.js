// Load categories for filter dropdown - ULTIMATE FIXED VERSION
async function loadCategoriesForFilter() {
    try {
        console.log('🔄 Attempting to load categories from API...');
        const response = await fetch(`${API_BASE_URL}/api/categories`);
        
        if (response.ok) {
            const categories = await response.json();
            console.log('✅ Categories loaded successfully:', categories);
            populateCategoryFilter(categories);
        } else {
            console.warn('⚠️ API returned error, using default categories');
            useDefaultCategories();
        }
    } catch (error) {
        console.warn('⚠️ Cannot connect to API, using default categories:', error.message);
        useDefaultCategories();
    }
}

// Populate category filter with data
function populateCategoryFilter(categories) {
    const categoryFilter = document.getElementById('categoryFilter');
    
    if (!categoryFilter) {
        console.warn('Category filter element not found');
        return;
    }
    
    // Clear existing options except "All Categories"
    while (categoryFilter.children.length > 1) {
        categoryFilter.removeChild(categoryFilter.lastChild);
    }
    
    // Add categories to dropdown
    if (categories && categories.length > 0) {
        categories.forEach(category => {
            const option = document.createElement('option');
            option.value = category.name;
            option.textContent = category.name;
            categoryFilter.appendChild(option);
        });
        console.log(`✅ Added ${categories.length} categories to filter`);
    } else {
        console.warn('No categories in response, using defaults');
        useDefaultCategories();
    }
}

// Use default categories when API is unavailable
function useDefaultCategories() {
    const categoryFilter = document.getElementById('categoryFilter');
    if (!categoryFilter) return;
    
    const defaultCategories = [
        'Technology', 
        'Sports', 
        'Politics', 
        'Business', 
        'Entertainment',
        'Health',
        'Science'
    ];
    
    // Only add if not already added
    if (categoryFilter.children.length <= 1) {
        defaultCategories.forEach(category => {
            const option = document.createElement('option');
            option.value = category;
            option.textContent = category;
            categoryFilter.appendChild(option);
        });
        console.log('✅ Default categories added as fallback');
    }
}

// Load all categories for management
async function loadCategories() {
    try {
        showLoading('categoriesTable', 'Loading categories...');
        
        const response = await fetch(`${API_BASE_URL}/api/categories`);
        
        if (response.ok) {
            const categories = await response.json();
            displayCategories(categories);
        } else {
            throw new Error(`Server error: ${response.status}`);
        }
    } catch (error) {
        console.error('Error loading categories:', error);
        showError('categoriesTable', 'Cannot load categories from server. Using demo data.');
        displayDemoCategories();
    }
}

// Display categories in table
function displayCategories(categories) {
    const tbody = document.getElementById('categoriesTable');
    
    if (!tbody) {
        console.error('Categories table body not found');
        return;
    }
    
    if (!categories || categories.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" class="text-center">No categories found</td></tr>';
        return;
    }
    
    tbody.innerHTML = categories.map(category => `
        <tr>
            <td>${escapeHtml(category.name)}</td>
            <td>${escapeHtml(category.description || 'No description')}</td>
            <td class="action-buttons">
                <button onclick="editCategory(${category.categoryId}, '${escapeHtml(category.name)}', '${escapeHtml(category.description || '')}')" 
                        class="btn btn-primary btn-sm">Edit</button>
                <button onclick="deleteCategory(${category.categoryId})" 
                        class="btn btn-danger btn-sm">Delete</button>
            </td>
        </tr>
    `).join('');
}

// Display demo categories when API is down
function displayDemoCategories() {
    const tbody = document.getElementById('categoriesTable');
    if (!tbody) return;
    
    const demoCategories = [
        { categoryId: 1, name: 'Technology', description: 'Tech news and innovations' },
        { categoryId: 2, name: 'Sports', description: 'Sports news and events' },
        { categoryId: 3, name: 'Politics', description: 'Political news and updates' },
        { categoryId: 4, name: 'Business', description: 'Business and economic news' },
        { categoryId: 5, name: 'Entertainment', description: 'Entertainment news' }
    ];
    
    tbody.innerHTML = demoCategories.map(category => `
        <tr>
            <td>${category.name} <span class="demo-badge">Demo</span></td>
            <td>${category.description}</td>
            <td class="action-buttons">
                <button class="btn btn-primary btn-sm" disabled>Edit</button>
                <button class="btn btn-danger btn-sm" disabled>Delete</button>
            </td>
        </tr>
    `).join('');
}

// Create or update category
async function saveCategory(categoryId = null) {
    const name = document.getElementById('categoryName').value.trim();
    const description = document.getElementById('categoryDescription').value.trim();
    
    if (!name) {
        showMessage('Category name is required', 'error');
        return;
    }
    
    const categoryData = { name, description };
    const url = categoryId ? 
        `${API_BASE_URL}/api/categories/${categoryId}` : 
        `${API_BASE_URL}/api/categories`;
    
    const method = categoryId ? 'PUT' : 'POST';
    
    try {
        const response = await fetch(url, {
            method: method,
            headers: getAuthHeaders(),
            body: JSON.stringify(categoryData)
        });
        
        if (response.ok) {
            showMessage(
                categoryId ? 'Category updated successfully' : 'Category created successfully', 
                'success'
            );
            resetCategoryForm();
            loadCategories();
        } else {
            const error = await response.json();
            throw new Error(error.message || 'Operation failed');
        }
    } catch (error) {
        console.error('Error saving category:', error);
        showMessage('Operation failed: ' + error.message, 'error');
    }
}

// Edit category
function editCategory(categoryId, name, description) {
    document.getElementById('categoryName').value = name;
    document.getElementById('categoryDescription').value = description;
    document.getElementById('formTitle').textContent = 'Edit Category';
    
    // Store category ID for update
    document.getElementById('categoryForm').setAttribute('data-category-id', categoryId);
    
    // Show cancel button
    const cancelBtn = document.getElementById('cancelEdit');
    if (cancelBtn) cancelBtn.style.display = 'inline-block';
}

// Delete category
async function deleteCategory(categoryId) {
    if (!confirm('Are you sure you want to delete this category?')) {
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE_URL}/api/categories/${categoryId}`, {
            method: 'DELETE',
            headers: getAuthHeaders()
        });
        
        if (response.ok) {
            showMessage('Category deleted successfully', 'success');
            loadCategories();
        } else {
            const error = await response.json();
            throw new Error(error.message || 'Delete failed');
        }
    } catch (error) {
        console.error('Error deleting category:', error);
        showMessage('Delete failed: ' + error.message, 'error');
    }
}

// Reset category form
function resetCategoryForm() {
    document.getElementById('categoryForm').reset();
    document.getElementById('formTitle').textContent = 'Add New Category';
    document.getElementById('categoryForm').removeAttribute('data-category-id');
    
    const cancelBtn = document.getElementById('cancelEdit');
    if (cancelBtn) cancelBtn.style.display = 'none';
}

// Utility functions
function escapeHtml(unsafe) {
    if (unsafe === null || unsafe === undefined) return '';
    return unsafe.toString()
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function showMessage(message, type = 'info') {
    const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
    alert(icon + ' ' + message);
}

function showLoading(elementId, message) {
    const element = document.getElementById(elementId);
    if (element) {
        element.innerHTML = `<div class="loading">${message}</div>`;
    }
}

function showError(elementId, message) {
    const element = document.getElementById(elementId);
    if (element) {
        element.innerHTML = `<div class="error-message">${message}</div>`;
    }
}

// Initialize categories management
function initializeCategoriesManagement() {
    loadCategories();
    
    const form = document.getElementById('categoryForm');
    if (form) {
        form.addEventListener('submit', function(e) {
            e.preventDefault();
            const categoryId = this.getAttribute('data-category-id');
            saveCategory(categoryId ? parseInt(categoryId) : null);
        });
    }
    
    const cancelBtn = document.getElementById('cancelEdit');
    if (cancelBtn) {
        cancelBtn.addEventListener('click', resetCategoryForm);
    }
}

// Make functions available globally
window.loadCategoriesForFilter = loadCategoriesForFilter;
window.loadCategories = loadCategories;
window.saveCategory = saveCategory;
window.editCategory = editCategory;
window.deleteCategory = deleteCategory;
window.resetCategoryForm = resetCategoryForm;
window.initializeCategoriesManagement = initializeCategoriesManagement;

// Auto-initialize
if (window.location.pathname.includes('manage-categories.html')) {
    document.addEventListener('DOMContentLoaded', initializeCategoriesManagement);
}