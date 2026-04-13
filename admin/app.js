const API_BASE_URL = 'https://localhost:44370';
let authToken = '';
let currentUserId = '';

// 1. Login Function
document.getElementById('loginForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;

    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/Login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                Email: email,
                Password: password,
                RememberMe: true
            })
        });

        if (response.ok) {
            const data = await response.json();
            
            console.log('Server Login Response:', data);

            authToken = data.token || data.access_token || data.jwt;
            
            if (authToken) {
                localStorage.setItem('authToken', authToken);
                
                document.getElementById('login-section').style.display = 'none';
                showSection('dashboard');
                
                await loadDashboardData();
                await loadUsers();
                await loadRoles();
                
                console.log('Login successful. Token saved.');
            } else {
                console.error('Login succeeded, but token was missing from response object.');
                alert('Login Error: Server did not return a valid token.');
            }
        } else {
            const errorData = await response.json();
            alert('Login failed: ' + (errorData.message || 'Invalid credentials'));
        }
    } catch (error) {
        console.error('Login error:', error);
        alert('Login error! Check console for details.');
    }
});

// 2. Check for existing token on page load
document.addEventListener('DOMContentLoaded', function() {
    const savedToken = localStorage.getItem('authToken');

    if (savedToken && savedToken !== 'undefined' && savedToken !== 'null') {
        authToken = savedToken;
        document.getElementById('login-section').style.display = 'none';
        showSection('dashboard');
        loadDashboardData();
        loadUsers();
        loadRoles();
    } else {
        localStorage.removeItem('authToken');
        authToken = '';
    }
    console.log('User Management System Loaded');
});

// 3. Show/Hide Sections
function showSection(sectionName, event = null) {
    // Hide all sections
    document.getElementById('dashboard-section').style.display = 'none';
    document.getElementById('users-section').style.display = 'none';
    document.getElementById('roles-section').style.display = 'none';

    // Show selected section
    document.getElementById(`${sectionName}-section`).style.display = 'block';

    // Update sidebar active state
    document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
    
    if (event) {
        event.target.classList.add('active');
    } else {
        // Find and activate the correct nav link by onclick attribute
        const navLinks = document.querySelectorAll('.nav-link');
        navLinks.forEach(link => {
            if (link.getAttribute('onclick')?.includes(sectionName)) {
                link.classList.add('active');
            }
        });
    }
}

// 4. Generic API call function
async function apiCall(url, options = {}) {
    if (!authToken) {
        console.error('No auth token available for call to:', url);
        return { success: false, error: 'No authentication token' };
    }

    const defaultOptions = {
        headers: {
            'Authorization': `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            ...options.headers 
        }
    };

    const finalOptions = { ...defaultOptions, ...options };
    delete finalOptions.headers; 
    finalOptions.headers = defaultOptions.headers;

    try {
        const response = await fetch(url, finalOptions);
        
        if (response.status === 401) {
            // Token expired or invalid
            localStorage.removeItem('authToken');
            authToken = '';
            alert('Session expired. Please login again.');
            document.getElementById('login-section').style.display = 'block';
            location.reload(); 
            return { success: false, error: 'Unauthorized' };
        }

        if (!response.ok) {
            const errorText = await response.text();
            return { 
                success: false, 
                error: errorText || `HTTP error! status: ${response.status}` 
            };
        }

        // Handle empty responses (like from DELETE requests)
        const text = await response.text();
        const data = text ? JSON.parse(text) : {};
        
        return { success: true, data };

    } catch (error) {
        console.error('API call error:', error);
        return { success: false, error: error.message };
    }
}

// 5. Load Dashboard Data
async function loadDashboardData() {
    try {
        if (!authToken) return; 

        console.log('Loading dashboard data...');
        
        const usersResult = await apiCall(`${API_BASE_URL}/api/Users/Count`);
        const rolesResult = await apiCall(`${API_BASE_URL}/api/Roles`);

        if (usersResult.success && rolesResult.success) {
            const count = (typeof usersResult.data === 'object' && usersResult.data.totalUsers !== undefined) 
                          ? usersResult.data.totalUsers 
                          : usersResult.data; 
            
            document.getElementById('totalUsers').textContent = count;
            document.getElementById('totalRoles').textContent = rolesResult.data.length;
        } else {
            console.error('Failed to load dashboard data');
        }
    } catch (error) {
        console.error('Error loading dashboard:', error);
    }
}

// 6. Load Users
async function loadUsers() {
    try {
        if (!authToken) return;

        console.log('Loading users...');
        const result = await apiCall(`${API_BASE_URL}/api/Users`);

        if (result.success) {
            displayUsers(result.data);
        } else {
            console.error('Failed to load users:', result.error);
        }
    } catch (error) {
        console.error('Error loading users:', error);
    }
}

// 7. Display Users - FIXED to use user.id, user.userName, user.email, and user.roles (camelCase)
function displayUsers(users) {
    const tbody = document.getElementById('usersTableBody');
    tbody.innerHTML = '';

    if (!users || users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center">No users found</td></tr>';
        return;
    }

    users.forEach(user => {
        const row = document.createElement('tr');
        // Access user.roles (camelCase)
        const userRoles = user.roles || []; 
        const rolesJson = JSON.stringify(userRoles).replace(/"/g, '&quot;');
        
        row.innerHTML = `
            <td>${user.userName || 'N/A'}</td>  <td>${user.email || 'N/A'}</td>     <td>${userRoles.join(', ') || 'No roles'}</td>
            <td>
                <button class="btn btn-sm btn-primary" onclick="openAssignRolesModal('${user.id}', '${user.userName || 'User'}', '${rolesJson}')">
                    <i class="fas fa-edit"></i> Assign Roles
                </button>
                <button class="btn btn-sm btn-danger" onclick="deleteUser('${user.id}')">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// 8. Load Roles
async function loadRoles() {
    try {
        if (!authToken) return;

        console.log('Loading roles...');
        const result = await apiCall(`${API_BASE_URL}/api/Roles`);

        if (result.success) {
            displayRoles(result.data);
        } else {
            console.error('Failed to load roles:', result.error);
        }
    } catch (error) {
        console.error('Error loading roles:', error);
    }
}

// 9. Display Roles - Uses role.id and role.name (camelCase) - Already correct
function displayRoles(roles) {
    const tbody = document.getElementById('rolesTableBody');
    tbody.innerHTML = '';

    if (!roles || roles.length === 0) {
        tbody.innerHTML = '<tr><td colspan="2" class="text-center">No roles found</td></tr>';
        return;
    }

    roles.forEach(role => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${role.name}</td>
            <td>
                <button class="btn btn-sm btn-danger" onclick="deleteRole('${role.id}')">
                    <i class="fas fa-trash"></i> Delete
                </button>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// 10. Open Assign Roles Modal - Uses role.id and role.name (camelCase) - Already correct
async function openAssignRolesModal(userId, userName, currentRolesJson) {
    currentUserId = userId;
    document.getElementById('userName').textContent = userName;

    try {
        const currentRoles = JSON.parse(currentRolesJson.replace(/&quot;/g, '"'));
        const result = await apiCall(`${API_BASE_URL}/api/Roles`);

        if (result.success) {
            const roles = result.data;
            const container = document.getElementById('rolesCheckboxContainer');
            container.innerHTML = '';

            roles.forEach(role => {
                const isChecked = currentRoles.includes(role.name);
                const checkbox = document.createElement('div');
                checkbox.className = 'form-check mb-2';
                checkbox.innerHTML = `
                    <input class="form-check-input" type="checkbox" value="${role.name}" id="role-${role.id}" ${isChecked ? 'checked' : ''}>
                    <label class="form-check-label" for="role-${role.id}">
                        ${role.name}
                    </label>
                `;
                container.appendChild(checkbox);
            });

            new bootstrap.Modal(document.getElementById('assignRolesModal')).show();
        } else {
            alert('Failed to load roles: ' + result.error);
        }
    } catch (error) {
        console.error('Error loading roles for modal:', error);
        alert('Error loading roles!');
    }
}

// 11. Update User Roles
async function updateUserRoles() {
    // Adding a guard clause for safety, although the fix in displayUsers should prevent this error
    if (!currentUserId) {
        alert("Error: User ID is missing. Cannot update roles.");
        console.error("currentUserId is undefined or empty when attempting role update.");
        return;
    }

    const checkboxes = document.querySelectorAll('#rolesCheckboxContainer input[type="checkbox"]:checked');
    const selectedRoles = Array.from(checkboxes).map(cb => cb.value);

    try {
        const result = await apiCall(`${API_BASE_URL}/api/Users/${currentUserId}/Roles`, {
            method: 'PUT',
            body: JSON.stringify(selectedRoles)
        });

        if (result.success) {
            alert('Roles updated successfully!');
            bootstrap.Modal.getInstance(document.getElementById('assignRolesModal')).hide();
            await loadUsers(); // Refresh users list
        } else {
            alert('Failed to update roles: ' + (result.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error updating roles:', error);
        alert('Error updating roles!');
    }
}

// 12. Show Create Role Modal
function showCreateRoleModal() {
    document.getElementById('roleName').value = '';
    new bootstrap.Modal(document.getElementById('createRoleModal')).show();
}

// 13. Create Role - Payload is correct for C# (using PascalCase 'Name') - Already correct
async function createRole() {
    const roleName = document.getElementById('roleName').value.trim();

    if (!roleName) {
        alert('Please enter role name!');
        return;
    }

    try {
        const result = await apiCall(`${API_BASE_URL}/api/Roles`, {
            method: 'POST',
            body: JSON.stringify({ Name: roleName })
        });

        if (result.success) {
            alert('Role created successfully!');
            bootstrap.Modal.getInstance(document.getElementById('createRoleModal')).hide();
            await loadRoles();
            await loadDashboardData();
        } else {
            alert('Failed to create role: ' + (result.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error creating role:', error);
        alert('Error creating role!');
    }
}

// 14. Delete Role
async function deleteRole(roleId) {
    if (!confirm('Are you sure you want to delete this role?')) return;

    try {
        const result = await apiCall(`${API_BASE_URL}/api/Roles/${roleId}`, {
            method: 'DELETE'
        });

        if (result.success) {
            alert('Role deleted successfully!');
            await loadRoles();
            await loadDashboardData();
        } else {
            alert('Failed to delete role: ' + (result.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error deleting role:', error);
        alert('Error deleting role!');
    }
}

// 15. Delete User
async function deleteUser(userId) {
    if (!confirm('Are you sure you want to delete this user?')) return;

    try {
        const result = await apiCall(`${API_BASE_URL}/api/Users/${userId}`, {
            method: 'DELETE'
        });

        if (result.success) {
            alert('User deleted successfully!');
            await loadUsers();
            await loadDashboardData();
        } else {
            alert('Failed to delete user: ' + (result.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error deleting user:', error);
        alert('Error deleting user!');
    }
}

// 16. Logout function
function logout() {
    authToken = '';
    localStorage.removeItem('authToken');
    document.getElementById('login-section').style.display = 'block';
    
    // Hide dashboard sections
    document.getElementById('dashboard-section').style.display = 'none';
    document.getElementById('users-section').style.display = 'none';
    document.getElementById('roles-section').style.display = 'none';
    
    // Clear inputs
    document.getElementById('email').value = '';
    document.getElementById('password').value = '';
}