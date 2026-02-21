let accounts = [];
let autoRefreshInterval;
const REFRESH_INTERVAL = 30000;

async function fetchAccounts() {
    try {
        const res = await fetch('/api/accounts');
        accounts = await res.json();
        renderAccounts();
        updateStats();
    } catch (err) {
        showToast('Failed to fetch accounts', 'error');
    }
}

async function addAccount(name, apiKey, provider) {
    try {
        const res = await fetch('/api/accounts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, apiKey, provider })
        });
        
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || 'Failed to add account');
        }
        
        const account = await res.json();
        accounts.push(account);
        renderAccounts();
        updateStats();
        showToast('Account added successfully', 'success');
        return true;
    } catch (err) {
        showToast(err.message, 'error');
        return false;
    }
}

async function deleteAccount(id) {
    if (!confirm('Are you sure you want to remove this account?')) return;
    
    try {
        const res = await fetch(`/api/accounts/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Failed to delete account');
        
        accounts = accounts.filter(a => a.id !== id);
        renderAccounts();
        updateStats();
        showToast('Account removed', 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function refreshAccount(id) {
    const card = document.querySelector(`[data-id="${id}"]`);
    if (card) {
        card.classList.add('status-loading');
        card.querySelector('.status-badge').className = 'status-badge status-loading';
        card.querySelector('.status-badge').textContent = 'Loading';
    }
    
    try {
        const res = await fetch(`/api/accounts/${id}/refresh`, { method: 'POST' });
        if (!res.ok) throw new Error('Failed to refresh');
        
        const updated = await res.json();
        const index = accounts.findIndex(a => a.id === id);
        if (index !== -1) {
            accounts[index] = updated;
        }
        
        renderAccounts();
        updateStats();
    } catch (err) {
        showToast(err.message, 'error');
        renderAccounts();
    }
}

async function refreshAllAccounts() {
    const refreshBtn = document.getElementById('refreshAllBtn');
    refreshBtn.disabled = true;
    refreshBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="spin"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14"/></svg> Refreshing...';
    
    try {
        const res = await fetch('/api/accounts/refresh-all', { method: 'POST' });
        if (!res.ok) throw new Error('Failed to refresh');
        
        accounts = await res.json();
        renderAccounts();
        updateStats();
        updateLastUpdated();
        showToast('All accounts refreshed', 'success');
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        refreshBtn.disabled = false;
        refreshBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14"/></svg> Refresh All';
    }
}

function renderAccounts() {
    const grid = document.getElementById('accountsGrid');
    const emptyState = document.getElementById('emptyState');
    
    if (accounts.length === 0) {
        grid.innerHTML = '';
        grid.appendChild(emptyState);
        if (emptyState) {
            emptyState.style.display = 'flex';
        }
        return;
    }
    
    if (emptyState) {
        emptyState.style.display = 'none';
    }
    grid.innerHTML = accounts.map(account => {
        const statusClass = getStatusClass(account);
        const statusText = getStatusText(account);
        const maskedKey = maskApiKey(account.apiKey);
        
        return `
            <div class="account-card ${statusClass}" data-id="${account.id}">
                <div class="card-header">
                    <div>
                        <div class="account-name">${escapeHtml(account.name)}</div>
                        <div class="account-key">${maskedKey}</div>
                        <div class="provider-badge">${account.provider ? account.provider.charAt(0).toUpperCase() + account.provider.slice(1) : 'Unknown'}</div>
                    </div>
                    <span class="status-badge ${statusClass}">${statusText}</span>
                </div>
                
                ${account.cooldown?.active ? `
                    <div class="cooldown-timer">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"/>
                            <polyline points="12 6 12 12 16 14"/>
                        </svg>
                        Cooldown: <span class="cooldown-value" data-reset="${account.cooldown.resetTime}">${account.cooldown.resetTime}s</span>
                    </div>
                ` : ''}
                
                ${account.error ? `
                    <div class="error-message">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"/>
                            <line x1="12" y1="8" x2="12" y2="12"/>
                            <line x1="12" y1="16" x2="12.01" y2="16"/>
                        </svg>
                        ${escapeHtml(account.error)}
                    </div>
                ` : ''}
                
                <div class="card-stats">
                    <div class="stat-item">
                        <div class="stat-item-label">Prompt Tokens</div>
                        <div class="stat-item-value">${formatNumber(account.usage?.promptTokens || 0)}</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-item-label">Completion</div>
                        <div class="stat-item-value">${formatNumber(account.usage?.completionTokens || 0)}</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-item-label">Total</div>
                        <div class="stat-item-value">${formatNumber(account.usage?.totalTokens || 0)}</div>
                    </div>
                </div>
                
                <div class="card-stats">
                    <div class="stat-item">
                        <div class="stat-item-label">Quota Left</div>
                        <div class="stat-item-value ${getQuotaClass(account.quota)}">${account.quota?.remaining !== 'Unknown' ? account.quota?.remaining : '-'}</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-item-label">Quota Limit</div>
                        <div class="stat-item-value">${account.quota?.limit !== 'Unknown' ? account.quota?.limit : '-'}</div>
                    </div>
                    <div class="stat-item">
                        <div class="stat-item-label">Last Checked</div>
                        <div class="stat-item-value" style="font-size: 0.75rem">${formatTime(account.lastChecked)}</div>
                    </div>
                </div>
                
                <div class="card-actions">
                    <button class="btn btn-secondary btn-sm" onclick="openEditProviderModal('${account.id}')">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                        </svg>
                        Provider
                    </button>
                    <button class="btn btn-secondary btn-sm" onclick="refreshAccount('${account.id}')">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                            <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14"/>
                        </svg>
                        Refresh
                    </button>
                    <button class="btn btn-danger btn-sm" onclick="deleteAccount('${account.id}')">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                            <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                        </svg>
                        Remove
                    </button>
                </div>
            </div>
        `;
    }).join('');
    
    startCooldownTimers();
}

function getStatusClass(account) {
    if (account.error) return 'status-error';
    if (account.cooldown?.active) return 'status-cooldown';
    return 'status-active';
}

function getStatusText(account) {
    if (account.error) return 'Error';
    if (account.cooldown?.active) return 'Cooldown';
    return 'Active';
}

function getQuotaClass(quota) {
    if (!quota || quota.remaining === 'Unknown') return '';
    const remaining = parseInt(quota.remaining);
    if (remaining <= 5) return 'error';
    if (remaining <= 20) return 'warning';
    return '';
}

function maskApiKey(key) {
    if (!key || key.length < 8) return '****';
    return key.substring(0, 6) + '...' + key.substring(key.length - 4);
}

function formatNumber(num) {
    if (num === undefined || num === null) return '0';
    return num.toLocaleString();
}

function formatTime(isoString) {
    if (!isoString) return 'Never';
    const date = new Date(isoString);
    return date.toLocaleTimeString();
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function updateStats() {
    document.getElementById('totalAccounts').textContent = accounts.length;
    document.getElementById('activeAccounts').textContent = accounts.filter(a => !a.error && !a.cooldown?.active).length;
    document.getElementById('cooldownAccounts').textContent = accounts.filter(a => a.cooldown?.active).length;
    document.getElementById('errorAccounts').textContent = accounts.filter(a => a.error).length;
}

function updateLastUpdated() {
    document.getElementById('lastUpdated').textContent = `Last updated: ${new Date().toLocaleTimeString()}`;
}

function startCooldownTimers() {
    document.querySelectorAll('.cooldown-value').forEach(el => {
        let seconds = parseInt(el.dataset.reset) || 0;
        if (seconds <= 0) return;
        
        const interval = setInterval(() => {
            seconds--;
            if (seconds <= 0) {
                clearInterval(interval);
                fetchAccounts();
            } else {
                el.textContent = `${seconds}s`;
            }
        }, 1000);
    });
}

function showToast(message, type = 'success') {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
            ${type === 'success' 
                ? '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'
                : '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'}
        </svg>
        ${escapeHtml(message)}
    `;
    document.body.appendChild(toast);
    
    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

let editingAccountId = null;

async function openEditProviderModal(accountId) {
    editingAccountId = accountId;
    const account = accounts.find(a => a.id === accountId);
    
    if (!account) return;
    
    // Populate the form with current values
    document.getElementById('editAccountName').value = account.name;
    document.getElementById('editProvider').value = account.provider || '';
    document.getElementById('editApiKey').value = account.apiKey;
    
    const modal = document.getElementById('editProviderModal');
    modal.classList.add('active');
}

async function updateProvider() {
    if (!editingAccountId) return;
    
    const newName = document.getElementById('editAccountName').value.trim();
    const newProvider = document.getElementById('editProvider').value;
    const newApiKey = document.getElementById('editApiKey').value.trim();
    
    if (!newName) {
        showToast('Please enter an account name', 'error');
        return;
    }
    
    if (!newProvider) {
        showToast('Please select a provider', 'error');
        return;
    }
    
    if (!newApiKey) {
        showToast('Please enter an API key', 'error');
        return;
    }
    
    try {
        const res = await fetch(`/api/accounts/${editingAccountId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                name: newName,
                provider: newProvider, 
                apiKey: newApiKey
            })
        });
        
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || 'Failed to update account');
        }
        
        const updated = await res.json();
        const index = accounts.findIndex(a => a.id === editingAccountId);
        if (index !== -1) {
            accounts[index] = updated;
        }
        
        renderAccounts();
        updateStats();
        document.getElementById('editProviderModal').classList.remove('active');
        showToast('Account updated successfully', 'success');
        editingAccountId = null;
    } catch (err) {
        showToast(err.message, 'error');
    }
}

document.getElementById('addAccountBtn').addEventListener('click', () => {
    document.getElementById('addModal').classList.add('active');
});

document.getElementById('closeModal').addEventListener('click', () => {
    document.getElementById('addModal').classList.remove('active');
});

document.getElementById('closeEditProviderModal').addEventListener('click', () => {
    document.getElementById('editProviderModal').classList.remove('active');
});

document.getElementById('cancelEditProvider').addEventListener('click', () => {
    document.getElementById('editProviderModal').classList.remove('active');
});

// Handle backdrop clicks for both modals
document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
        const modal = e.target.closest('.modal');
        if (modal) {
            modal.classList.remove('active');
        }
    });
});

document.getElementById('editProviderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await updateProvider();
});

document.getElementById('addAccountForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('accountName').value;
    const apiKey = document.getElementById('apiKey').value;
    const provider = document.getElementById('provider').value;
    
    const success = await addAccount(name, apiKey, provider);
    if (success) {
        document.getElementById('addModal').classList.remove('active');
        document.getElementById('addAccountForm').reset();
    }
});

document.getElementById('refreshAllBtn').addEventListener('click', refreshAllAccounts);

fetchAccounts();
updateLastUpdated();
autoRefreshInterval = setInterval(refreshAllAccounts, REFRESH_INTERVAL);

const style = document.createElement('style');
style.textContent = `
    .spin {
        animation: spin 1s linear infinite;
    }
    @keyframes spin {
        to { transform: rotate(360deg); }
    }
`;
document.head.appendChild(style);
