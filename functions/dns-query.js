// functions/dns-query.js
// 极简 DoH 服务 - Cloudflare Pages Functions
// 仅支持 GET 请求，响应格式为 application/dns-json
// 上游：Cloudflare 公共 DoH

const UPSTREAM = 'https://cloudflare-dns.com/dns-query';
const TIMEOUT = 5000; // 5 秒

export async function onRequest(context) {
    const { request } = context;
    const url = new URL(request.url);
    
    // 1. 只处理 /dns-query 路径的 GET 请求
    if (url.pathname !== '/dns-query') {
        return new Response('Not Found', { status: 404 });
    }
    
    if (request.method !== 'GET') {
        return new Response(JSON.stringify({
            Status: 0,
            Comment: 'Method Not Allowed. Only GET is supported.'
        }), {
            status: 405,
            headers: { 
                'Content-Type': 'application/dns-json',
                'Allow': 'GET'
            }
        });
    }

    // 2. 检查是否有查询参数
    if (!url.search || url.search === '?') {
        return new Response(JSON.stringify({
            Status: 0,
            Comment: 'Missing query parameter. Usage: ?name=example.com&type=A'
        }), {
            status: 400,
            headers: { 'Content-Type': 'application/dns-json' }
        });
    }

    try {
        // 3. 构建上游请求（仅透传查询参数）
        const upstreamUrl = new URL(UPSTREAM);
        upstreamUrl.search = url.search;
        
        // 4. 发起请求（带超时控制）
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), TIMEOUT);
        
        const response = await fetch(upstreamUrl.toString(), {
            method: 'GET',
            headers: {
                'Accept': 'application/dns-json'
            },
            signal: controller.signal
        }).finally(() => clearTimeout(timeoutId));

        // 5. 返回上游响应
        const responseData = await response.text();
        return new Response(responseData, {
            status: response.status,
            headers: {
                'Content-Type': 'application/dns-json',
                'Cache-Control': 'public, max-age=300',
                'Access-Control-Allow-Origin': '*'
            }
        });

    } catch (error) {
        // 6. 错误处理（方案 B：返回标准 JSON）
        let statusCode = 500;
        let errorMessage = 'Internal Server Error';
        
        if (error.name === 'AbortError') {
            statusCode = 504;
            errorMessage = 'Upstream DNS Timeout';
        } else if (error.message.includes('ENOTFOUND') || error.message.includes('ECONNREFUSED')) {
            statusCode = 503;
            errorMessage = 'Upstream DNS Unavailable';
        }
        
        return new Response(JSON.stringify({
            Status: 0,
            TC: false,
            RD: true,
            RA: false,
            AD: false,
            CD: false,
            Question: [],
            Answer: [],
            Comment: `DoH service error: ${errorMessage}`
        }), {
            status: statusCode,
            headers: {
                'Content-Type': 'application/dns-json',
                'Access-Control-Allow-Origin': '*'
            }
        });
    }
}
