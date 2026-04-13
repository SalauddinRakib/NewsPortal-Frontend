// poll.js - Dynamic Poll Handler
// Use var to allow redeclaration if multiple scripts define it
var API_BASE_URL = window.API_BASE_URL || 'https://globaltimesbd.com';
window.API_BASE_URL = API_BASE_URL;

let currentPoll = null;
let hasVoted = false;

/**
 * Load and display the active poll
 */
async function loadActivePoll() {
    // Clean API_BASE_URL
    const baseUrl = API_BASE_URL.endsWith('/') ? API_BASE_URL.slice(0, -1) : API_BASE_URL;

    try {
        // 1. Try fetching all polls from the main endpoint with Caching
        // Use window.CacheManager if available
        let response;
        if (window.CacheManager) {
            // Cache poll for 10 minutes
            response = await window.CacheManager.fetchWithCache(`${baseUrl}/api/opinionpolls/all`, 10 * 60 * 1000);
        } else {
            response = await fetch(`${baseUrl}/api/opinionpolls/all`);
        }

        // 2. Fallback to base endpoint if /all fails (per Admin panel logic)
        if (!response.ok && response.status === 404) {
            // If cache failed or was 404, we might not want to cache the fallback immediately or separate key
            console.log('/all endpoint failed, trying base endpoint...');
            response = await fetch(`${baseUrl}/api/opinionpolls`);
        }

        if (response.ok) {
            const polls = await response.json();
            // Handle both array and single object response
            const pollsArray = Array.isArray(polls) ? polls : [polls];

            // Find active poll that hasn't expired
            const now = new Date();
            const activePoll = pollsArray.find(p => {
                const isActive = p.isActive !== undefined ? p.isActive : (p.IsActive !== undefined ? p.IsActive : true);
                const endDate = new Date(p.endDate || p.EndDate);
                return isActive && endDate > now;
            });

            if (activePoll) {
                // Normalize properties
                currentPoll = {
                    pollId: activePoll.pollId || activePoll.id || activePoll.Id,
                    question: activePoll.question || activePoll.Question,
                    forVotes: activePoll.forVotes || activePoll.ForVotes || 0,
                    againstVotes: activePoll.againstVotes || activePoll.AgainstVotes || 0,
                    neutralVotes: activePoll.neutralVotes || activePoll.NeutralVotes || 0,
                    isActive: true
                };
                displayPoll(currentPoll);
            } else {
                // No active poll found
                hidePollWidget();
            }
        } else {
            console.log('No polls found or API error:', response.status);
            hidePollWidget();
        }
    } catch (error) {
        console.error('Error loading poll:', error);
        hidePollWidget();
    }
}

/**
 * Display the poll in the widget
 */
function displayPoll(poll) {
    const pollWidget = document.querySelector('.poll-widget');
    if (!pollWidget) return;

    // Check if user already voted (using localStorage)
    const votedPollId = localStorage.getItem('voted_poll_id');
    hasVoted = votedPollId && parseInt(votedPollId) === poll.pollId;

    // Get current language
    const currentLang = window.currentLang || 'bn';

    // Set question based on language
    const question = poll.question || 'No question available';

    // Calculate total votes
    const totalVotes = (poll.forVotes || 0) + (poll.againstVotes || 0) + (poll.neutralVotes || 0);

    const pollBody = pollWidget.querySelector('.poll-body');
    if (!pollBody) return;

    // If already voted, show results
    if (hasVoted) {
        pollBody.innerHTML = `
            <p class="poll-question">${question}</p>
            <div class="poll-results">
                <div class="poll-result-item">
                    <div class="poll-result-label">
                        <span>${currentLang === 'bn' ? 'হ্যাঁ' : 'Yes'}</span>
                        <span class="poll-result-percentage">${calculatePercentage(poll.forVotes, totalVotes)}%</span>
                    </div>
                    <div class="poll-result-bar">
                        <div class="poll-result-fill for" style="width: ${calculatePercentage(poll.forVotes, totalVotes)}%"></div>
                    </div>
                    <span class="poll-result-count">${poll.forVotes || 0} ${currentLang === 'bn' ? 'ভোট' : 'votes'}</span>
                </div>
                <div class="poll-result-item">
                    <div class="poll-result-label">
                        <span>${currentLang === 'bn' ? 'না' : 'No'}</span>
                        <span class="poll-result-percentage">${calculatePercentage(poll.againstVotes, totalVotes)}%</span>
                    </div>
                    <div class="poll-result-bar">
                        <div class="poll-result-fill against" style="width: ${calculatePercentage(poll.againstVotes, totalVotes)}%"></div>
                    </div>
                    <span class="poll-result-count">${poll.againstVotes || 0} ${currentLang === 'bn' ? 'ভোট' : 'votes'}</span>
                </div>
                <div class="poll-result-item">
                    <div class="poll-result-label">
                        <span>${currentLang === 'bn' ? 'মন্তব্য নেই' : 'No Comment'}</span>
                        <span class="poll-result-percentage">${calculatePercentage(poll.neutralVotes, totalVotes)}%</span>
                    </div>
                    <div class="poll-result-bar">
                        <div class="poll-result-fill neutral" style="width: ${calculatePercentage(poll.neutralVotes, totalVotes)}%"></div>
                    </div>
                    <span class="poll-result-count">${poll.neutralVotes || 0} ${currentLang === 'bn' ? 'ভোট' : 'votes'}</span>
                </div>
                <div class="poll-total-votes">
                    ${currentLang === 'bn' ? 'মোট ভোট' : 'Total Votes'}: ${totalVotes}
                </div>
            </div>
        `;
    } else {
        // Show voting form
        pollBody.innerHTML = `
            <p class="poll-question">${question}</p>
            <form id="pollVoteForm" onsubmit="submitVote(event)">
                <div class="radio">
                    <label>
                        <input type="radio" name="voteOption" value="for" required>
                        ${currentLang === 'bn' ? 'হ্যাঁ' : 'Yes'}
                    </label>
                </div>
                <div class="radio">
                    <label>
                        <input type="radio" name="voteOption" value="against" required>
                        ${currentLang === 'bn' ? 'না' : 'No'}
                    </label>
                </div>
                <div class="radio">
                    <label>
                        <input type="radio" name="voteOption" value="neutral" required>
                        ${currentLang === 'bn' ? 'মন্তব্য নেই' : 'No Comment'}
                    </label>
                </div>
                <button type="submit" class="btn btn-primary btn-sm btn-block">
                    ${currentLang === 'bn' ? 'ভোট দিন' : 'Vote'}
                </button>
            </form>
        `;
    }

    // Show the widget
    pollWidget.style.display = 'block';
}

/**
 * Calculate percentage for poll results
 */
function calculatePercentage(votes, total) {
    if (total === 0) return 0;
    return Math.round((votes / total) * 100);
}

/**
 * Hide the poll widget when no active poll
 */
function hidePollWidget() {
    const pollWidget = document.querySelector('.poll-widget');
    if (pollWidget) {
        pollWidget.style.display = 'none';
    }
}

/**
 * Submit a vote
 */
async function submitVote(event) {
    event.preventDefault();

    if (!currentPoll) {
        alert('No active poll available');
        return;
    }

    const form = event.target;
    const formData = new FormData(form);
    const voteOption = formData.get('voteOption');

    if (!voteOption) {
        alert('Please select an option');
        return;
    }

    // Disable form while submitting
    const submitBtn = form.querySelector('button[type="submit"]');
    const originalText = submitBtn ? submitBtn.innerHTML : '';

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Submitting...';
    }

    // Clean API_BASE_URL
    const baseUrl = API_BASE_URL.endsWith('/') ? API_BASE_URL.slice(0, -1) : API_BASE_URL;

    try {
        // Simple unique ID for the voter if not present
        let voterId = localStorage.getItem('poll_voter_id');
        if (!voterId) {
            voterId = 'v_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('poll_voter_id', voterId);
        }

        const response = await fetch(`${baseUrl}/api/opinionpolls/vote`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({
                pollId: parseInt(currentPoll.pollId),
                voteType: voteOption,
                voterId: voterId,
                voterName: 'Anonymous'
            })
        });

        if (response.ok) {
            const result = await response.json();

            // Store voted poll ID in localStorage
            localStorage.setItem('voted_poll_id', currentPoll.pollId.toString());
            hasVoted = true;

            // Update current poll data with new vote counts
            if (result.forVotes !== undefined) currentPoll.forVotes = result.forVotes;
            else if (result.ForVotes !== undefined) currentPoll.forVotes = result.ForVotes;

            if (result.againstVotes !== undefined) currentPoll.againstVotes = result.againstVotes;
            else if (result.AgainstVotes !== undefined) currentPoll.againstVotes = result.AgainstVotes;

            if (result.neutralVotes !== undefined) currentPoll.neutralVotes = result.neutralVotes;
            else if (result.NeutralVotes !== undefined) currentPoll.neutralVotes = result.NeutralVotes;

            // Show success message
            const currentLang = window.currentLang || 'bn';
            showVoteSuccess(currentLang === 'bn' ? 'আপনার ভোট সফলভাবে জমা হয়েছে!' : 'Your vote has been submitted successfully!');

            // Display results
            displayPoll(currentPoll);
        } else {
            throw new Error(`Failed to submit vote: ${response.status}`);
        }
    } catch (error) {
        console.error('Detailed error submitting vote:', error);

        // If it's a Failed to fetch / ERR_HTTP2_PROTOCOL_ERROR, it might be a CORS or server crash
        if (error.name === 'TypeError' && error.message === 'Failed to fetch') {
            console.warn('Network error detected. This could be due to CORS or a server-side crash.');
        }

        const currentLang = window.currentLang || 'bn';
        alert(currentLang === 'bn' ? 'ভোট জমা দিতে ব্যর্থ। আবার চেষ্টা করুন।' : 'Failed to submit vote. Please try again.');

        // Re-enable form
        const submitBtn = form.querySelector('button[type="submit"]');
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalText;
        }
    }
}

/**
 * Show success message
 */
function showVoteSuccess(message) {
    const pollBody = document.querySelector('.poll-body');
    if (!pollBody) return;

    // Create and show success message
    const successDiv = document.createElement('div');
    successDiv.className = 'poll-success-message';
    successDiv.style.cssText = 'background: #d4edda; color: #155724; padding: 10px; margin-bottom: 15px; border-radius: 4px; border: 1px solid #c3e6cb; text-align: center;';
    successDiv.innerHTML = `<i class="fa fa-check-circle"></i> ${message}`;

    pollBody.insertBefore(successDiv, pollBody.firstChild);

    // Remove message after 3 seconds
    setTimeout(() => {
        successDiv.remove();
    }, 3000);
}

/**
 * Initialize poll on page load
 */
document.addEventListener('DOMContentLoaded', function () {
    // Load active poll when page loads - Deferred to unblock critical resources
    setTimeout(loadActivePoll, 2000);

    // Listen for language changes to update poll display
    const langToggle = document.getElementById('langToggle');
    if (langToggle) {
        langToggle.addEventListener('click', function () {
            // Reload poll to reflect language change
            if (currentPoll) {
                displayPoll(currentPoll);
            }
        });
    }
});

// Export functions for use in HTML
window.submitVote = submitVote;
window.loadActivePoll = loadActivePoll;
