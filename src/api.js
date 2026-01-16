const apiUrl = process.env.API_BASE_URL;

let timeoutHandler;

function evaluateCredentials(credentials) {
    if (!credentials) {
        window.location.href = '../login';
    } else if (Date.now() > credentials.expiry) {
        window.location.href = '../login';
    }

    if (timeoutHandler) clearTimeout(timeoutHandler);

    timeoutHandler = setTimeout(() => {
        alert('Session has expired. Please log in again.');
        window.location.href = '../login';
    }, credentials.expiry - Date.now());
}

export async function postRequest(credentials, payload) {
    try {
        evaluateCredentials(credentials);
        const res = await fetch(`${apiUrl}/data-request`, {
            method: 'POST',
            headers: credentials ? { 'Content-Type': 'application/json', Credentials: JSON.stringify(credentials) } : { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            if (res.status === 401) window.location = '../login';
            throw new Error(`API error ${res.status}`);
        }
        return await res.json().catch(() => ({}));
    } catch (error) {
        console.error('Error in getUserInfo:', error);
        alert('An error occurred while fetching user information. Please try logging in again.');
        window.location.href = '../login';
    }
}

export async function getUserInfo(credentials, subscriberId) {
    try {
        evaluateCredentials(credentials);

        const res = await fetch(`${apiUrl}/user/info`, {
            method: 'POST',
            headers: credentials ? { 'Content-Type': 'application/json', Credentials: JSON.stringify(credentials) } : { 'Content-Type': 'application/json' },
            body: JSON.stringify(subscriberId),
        });
        if (!res.ok) throw new Error(`API error ${res.status}`);
        return await res.json().catch(() => ({}));
    } catch (error) {
        console.error('Error in getUserInfo:', error);
        alert('An error occurred while fetching user information. Please try logging in again.');
        window.location.href = '../login';
    }
}

export async function getLookupValues(credentials, tableName) {
    try {
        evaluateCredentials(credentials);

        const res = await fetch(`${apiUrl}/lookup/${tableName}`, {
            method: 'GET',
            headers: credentials ? { 'Content-Type': 'application/json', Credentials: JSON.stringify(credentials) } : { 'Content-Type': 'application/json' },
        });
        if (!res.ok) {
            if (res.status === 401) window.location = '../login';
            throw new Error(`API error ${res.status}`);
        }
        return await res.json().catch(() => ({}));
    } catch (error) {
        console.error('Error in getUserInfo:', error);
        alert('An error occurred while fetching user information. Please try logging in again.');
        window.location.href = '../login';
    }
}
