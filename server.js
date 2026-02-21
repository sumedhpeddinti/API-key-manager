const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const https = require('https');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let accounts = [];

function loadAccounts() {
    try {
        if (fs.existsSync('accounts.json')) {
            const data = fs.readFileSync('accounts.json', 'utf8');
            accounts = JSON.parse(data);
        }
    } catch (err) {
        accounts = [];
    }
}

function saveAccounts() {
    fs.writeFileSync('accounts.json', JSON.stringify(accounts, null, 2));
}

loadAccounts();

function checkApiUsage(apiKey, provider) {
    if (provider === 'gemini') return checkGeminiUsage(apiKey);
    if (provider === 'openrouter') return checkOpenRouterUsage(apiKey);
    if (provider === 'anthropic') return checkAnthropicUsage(apiKey);
    if (provider === 'groq') return checkGroqUsage(apiKey);
    if (provider === 'mistral') return checkMistralUsage(apiKey);
    if (provider === 'together') return checkTogetherUsage(apiKey);
    if (provider === 'cohere') return checkCohereUsage(apiKey);
    if (provider === 'huggingface') return checkHuggingFaceUsage(apiKey);
    
    return Promise.resolve({
        status: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        remaining: 'Unknown',
        limit: 'Unknown',
        cooldownActive: false,
        cooldownReset: null,
        error: 'Unknown provider'
    });
}

function checkGeminiUsage(apiKey) {
    return new Promise((resolve) => {
        const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
        
        const req = https.get(url, { timeout: 10000 }, (res) => {
            let data = '';
            
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    status: res.statusCode,
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                const remainingHeader = res.headers['x-ratelimit-remaining-requests'] || res.headers['x-ratelimit-remaining-tokens'];
                if (remainingHeader) {
                    usage.remaining = parseInt(remainingHeader) || remainingHeader;
                }

                const limitHeader = res.headers['x-ratelimit-limit-requests'] || res.headers['x-ratelimit-limit-tokens'];
                if (limitHeader) {
                    usage.limit = parseInt(limitHeader) || limitHeader;
                }

                const retryAfter = res.headers['retry-after'];
                if (retryAfter || res.statusCode === 429) {
                    usage.cooldownActive = true;
                    usage.cooldownReset = retryAfter ? parseInt(retryAfter) : 60;
                }

                if (res.statusCode === 200) {
                    try {
                        const parsed = JSON.parse(data);
                        usage.models = parsed.models || [];
                    } catch (e) {}
                } else if (res.statusCode === 401) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited - cooldown active';
                } else {
                    usage.error = `HTTP ${res.statusCode}`;
                }

                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                status: 0,
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                status: 0,
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });
    });
}

function checkOpenRouterUsage(apiKey) {
    return new Promise((resolve) => {
        const options = {
            hostname: 'openrouter.ai',
            path: '/api/v1/auth/key',
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'HTTP-Referer': 'http://localhost:3000',
                'X-Title': 'API Manager'
            },
            timeout: 10000
        };

        const req = https.request(options, (res) => {
            let data = '';
            
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                if (res.statusCode === 200) {
                    try {
                        const parsed = JSON.parse(data);
                        usage.remaining = Math.round((parsed.balance || 0) * 10000) / 100 + ' USD';
                        usage.limit = 'Pay-as-you-go';
                    } catch (e) {}
                } else if (res.statusCode === 401 || res.statusCode === 403) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited';
                    usage.cooldownActive = true;
                    usage.cooldownReset = 60;
                } else {
                    usage.error = `HTTP ${res.statusCode}`;
                }

                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });

        req.end();
    });
}

function checkAnthropicUsage(apiKey) {
    return new Promise((resolve) => {
        const options = {
            hostname: 'api.anthropic.com',
            path: '/v1/models',
            method: 'GET',
            headers: {
                'x-api-key': apiKey,
                'anthropic-version': '2023-06-01'
            },
            timeout: 10000
        };

        const req = https.request(options, (res) => {
            let data = '';
            
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                if (res.statusCode === 200) {
                    usage.remaining = 'Active';
                    usage.limit = 'Active';
                } else if (res.statusCode === 401 || res.statusCode === 403) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited';
                    usage.cooldownActive = true;
                    usage.cooldownReset = 60;
                } else {
                    usage.error = `HTTP ${res.statusCode}`;
                }

                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });

        req.end();
    });
}

function checkGroqUsage(apiKey) {
    return new Promise((resolve) => {
        const options = {
            hostname: 'api.groq.com',
            path: '/openai/v1/models',
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${apiKey}`
            },
            timeout: 10000
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                if (res.statusCode === 200) {
                    usage.remaining = 'Active';
                    usage.limit = 'Free tier available';
                } else if (res.statusCode === 401 || res.statusCode === 403) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited';
                    usage.cooldownActive = true;
                    usage.cooldownReset = 60;
                } else {
                    usage.error = `HTTP ${res.statusCode}`;
                }
                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });

        req.end();
    });
}

function checkMistralUsage(apiKey) {
    return new Promise((resolve) => {
        const options = {
            hostname: 'api.mistral.ai',
            path: '/v1/models',
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${apiKey}`
            },
            timeout: 10000
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                if (res.statusCode === 200) {
                    usage.remaining = 'Active';
                    usage.limit = 'Free tier available';
                } else if (res.statusCode === 401 || res.statusCode === 403) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited';
                    usage.cooldownActive = true;
                    usage.cooldownReset = 60;
                } else {
                    usage.error = `HTTP ${res.statusCode}`;
                }
                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });

        req.end();
    });
}

function checkTogetherUsage(apiKey) {
    return new Promise((resolve) => {
        const options = {
            hostname: 'api.together.xyz',
            path: '/v1/models/list',
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${apiKey}`
            },
            timeout: 10000
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                if (res.statusCode === 200) {
                    usage.remaining = 'Active';
                    usage.limit = 'Free credits available';
                } else if (res.statusCode === 401 || res.statusCode === 403) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited';
                    usage.cooldownActive = true;
                    usage.cooldownReset = 60;
                } else {
                    usage.error = `HTTP ${res.statusCode}`;
                }
                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });

        req.end();
    });
}

function checkCohereUsage(apiKey) {
    return new Promise((resolve) => {
        const options = {
            hostname: 'api.cohere.ai',
            path: '/v1/models',
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${apiKey}`
            },
            timeout: 10000
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                if (res.statusCode === 200) {
                    usage.remaining = 'Active';
                    usage.limit = 'Free trial available';
                } else if (res.statusCode === 401 || res.statusCode === 403) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited';
                    usage.cooldownActive = true;
                    usage.cooldownReset = 60;
                } else {
                    usage.error = `HTTP ${res.statusCode}`;
                }
                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });

        req.end();
    });
}

function checkHuggingFaceUsage(apiKey) {
    return new Promise((resolve) => {
        const options = {
            hostname: 'huggingface.co',
            path: '/api/whoami',
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${apiKey}`
            },
            timeout: 10000
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                if (res.statusCode === 200) {
                    usage.remaining = 'Active';
                    usage.limit = 'Free tier available';
                } else if (res.statusCode === 401 || res.statusCode === 403) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited';
                    usage.cooldownActive = true;
                    usage.cooldownReset = 60;
                } else {
                    usage.error = `HTTP ${res.statusCode}`;
                }
                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });

        req.end();
    });
}

function checkGeminiTokenUsage(apiKey) {
    return new Promise((resolve) => {
        const url = `https://generativelanguage.googleapis.com/v1beta2/models/gemini-pro:generateContent?key=${apiKey}`;
        
        const postData = JSON.stringify({
            contents: [{ parts: [{ text: "ping" }] }]
        });

        const options = {
            hostname: 'generativelanguage.googleapis.com',
            path: `/v1beta2/models/gemini-pro:generateContent?key=${apiKey}`,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            },
            timeout: 10000
        };

        const req = https.request(options, (res) => {
            let data = '';
            
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const usage = {
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    remaining: 'Unknown',
                    limit: 'Unknown',
                    cooldownActive: false,
                    cooldownReset: null,
                    error: null
                };

                const remainingReq = res.headers['x-ratelimit-remaining-requests'];
                if (remainingReq) {
                    usage.remaining = parseInt(remainingReq);
                }

                const limitReq = res.headers['x-ratelimit-limit-requests'];
                if (limitReq) {
                    usage.limit = parseInt(limitReq);
                }

                const retryAfter = res.headers['retry-after'];
                if (retryAfter || res.statusCode === 429) {
                    usage.cooldownActive = true;
                    usage.cooldownReset = retryAfter ? parseInt(retryAfter) : 60;
                }

                if (res.statusCode === 200) {
                    try {
                        const parsed = JSON.parse(data);
                        if (parsed.usageMetadata) {
                            usage.promptTokens = parsed.usageMetadata.promptTokenCount || 0;
                            usage.completionTokens = parsed.usageMetadata.candidatesTokenCount || 0;
                            usage.totalTokens = parsed.usageMetadata.totalTokenCount || 0;
                        }
                    } catch (e) {}
                } else if (res.statusCode === 401) {
                    usage.error = 'Invalid API key';
                } else if (res.statusCode === 403) {
                    usage.error = 'API key disabled or insufficient permissions';
                } else if (res.statusCode === 429) {
                    usage.error = 'Rate limited';
                }

                resolve(usage);
            });
        });

        req.on('error', (err) => {
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: err.message
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                remaining: 'Unknown',
                limit: 'Unknown',
                cooldownActive: false,
                cooldownReset: null,
                error: 'Request timeout'
            });
        });

        req.write(postData);
        req.end();
    });
}

app.get('/api/accounts', (req, res) => {
    res.json(accounts);
});

app.post('/api/accounts', async (req, res) => {
    const { name, apiKey, provider } = req.body;
    
    if (!name || !apiKey || !provider) {
        return res.status(400).json({ error: 'Name, API key, and provider are required' });
    }

    const usage = await checkApiUsage(apiKey, provider);
    
    const account = {
        id: uuidv4(),
        name,
        apiKey,
        provider,
        addedAt: new Date().toISOString(),
        lastChecked: new Date().toISOString(),
        usage: {
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            totalTokens: usage.totalTokens
        },
        quota: {
            remaining: usage.remaining,
            limit: usage.limit
        },
        cooldown: {
            active: usage.cooldownActive,
            resetTime: usage.cooldownReset
        },
        status: usage.error ? 'error' : (usage.cooldownActive ? 'cooldown' : 'active'),
        error: usage.error
    };

    accounts.push(account);
    saveAccounts();
    res.json(account);
});

app.delete('/api/accounts/:id', (req, res) => {
    const { id } = req.params;
    const index = accounts.findIndex(a => a.id === id);
    
    if (index === -1) {
        return res.status(404).json({ error: 'Account not found' });
    }

    accounts.splice(index, 1);
    saveAccounts();
    res.json({ success: true });
});

app.patch('/api/accounts/:id', async (req, res) => {
    const { id } = req.params;
    const { provider, apiKey, name } = req.body;
    
    const account = accounts.find(a => a.id === id);
    
    if (!account) {
        return res.status(404).json({ error: 'Account not found' });
    }
    
    // Update name if provided
    if (name) {
        account.name = name;
    }
    
    // Update API key if provided
    if (apiKey) {
        account.apiKey = apiKey;
    }
    
    // Update provider if provided (use current if not specified)
    const providerToUse = provider || account.provider;
    if (!providerToUse) {
        return res.status(400).json({ error: 'Provider is required' });
    }
    
    account.provider = providerToUse;
    
    // Re-check the API usage with the new/current provider and key
    const usage = await checkApiUsage(account.apiKey, providerToUse);
    
    account.lastChecked = new Date().toISOString();
    account.usage = {
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens
    };
    account.quota = {
        remaining: usage.remaining,
        limit: usage.limit
    };
    account.cooldown = {
        active: usage.cooldownActive,
        resetTime: usage.cooldownReset
    };
    account.status = usage.error ? 'error' : (usage.cooldownActive ? 'cooldown' : 'active');
    account.error = usage.error;
    
    saveAccounts();
    res.json(account);
});

app.post('/api/accounts/:id/refresh', async (req, res) => {
    const { id } = req.params;
    const account = accounts.find(a => a.id === id);
    
    if (!account) {
        return res.status(404).json({ error: 'Account not found' });
    }

    const usage = await checkApiUsage(account.apiKey, account.provider);
    
    account.lastChecked = new Date().toISOString();
    account.usage = {
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens
    };
    account.quota = {
        remaining: usage.remaining,
        limit: usage.limit
    };
    account.cooldown = {
        active: usage.cooldownActive,
        resetTime: usage.cooldownReset
    };
    account.status = usage.error ? 'error' : (usage.cooldownActive ? 'cooldown' : 'active');
    account.error = usage.error;

    saveAccounts();
    res.json(account);
});

app.post('/api/accounts/refresh-all', async (req, res) => {
    const results = [];
    
    for (const account of accounts) {
        const usage = await checkApiUsage(account.apiKey, account.provider);
        
        account.lastChecked = new Date().toISOString();
        account.usage = {
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
            totalTokens: usage.totalTokens
        };
        account.quota = {
            remaining: usage.remaining,
            limit: usage.limit
        };
        account.cooldown = {
            active: usage.cooldownActive,
            resetTime: usage.cooldownReset
        };
        account.status = usage.error ? 'error' : (usage.cooldownActive ? 'cooldown' : 'active');
        account.error = usage.error;

        results.push(account);
    }

    saveAccounts();
    res.json(results);
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`API Manager running at http://0.0.0.0:${PORT}`);
});
