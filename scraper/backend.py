from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from playwright.async_api import async_playwright
import asyncio
import json
import traceback

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def parse_cookie_string(cookie_str: str, domain: str = ".instagram.com"):
    cookies = []
    if not cookie_str:
        return cookies
    for pair in cookie_str.split(';'):
        if '=' not in pair: continue
        k, v = pair.split('=', 1)
        cookies.append({
            'name': k.strip(),
            'value': v.strip(),
            'domain': domain,
            'path': '/'
        })
    return cookies

@app.get("/")
async def root():
    return {"status": "Instagram Scraper API Online"}

@app.post("/api/instagram/{username}")
async def fetch_instagram(username: str, ig_cookie: str = Header(None, alias="X-Instagram-Cookie")):
    if not ig_cookie:
        raise HTTPException(status_code=400, detail="Missing X-Instagram-Cookie header")

    json_payload = None
    print(f"[*] Starting fetch for @{username}...")

    async with async_playwright() as p:
        # Use an even more realistic setup
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            viewport={"width": 1280, "height": 1000}
        )
        
        await context.add_cookies(parse_cookie_string(ig_cookie))
        page = await context.new_page()

        # Intercept JSON responses
        async def handle_response(response):
            nonlocal json_payload
            try:
                url = response.url
                if response.request.resource_type in ["xhr", "fetch"] and response.status == 200:
                    # Stricter check: Look for actual post data signatures
                    # Look for post data signatures
                    if any(sig in url for sig in ["graphql/query", "web_profile_info", "api/v1/feed/user", "api/v1/tags/"]):
                        data = await response.json()
                        data_str = json.dumps(data)
                        
                        # We specifically want the 'timeline' or 'sections' posts
                        if any(k in data_str for k in ["edge_owner_to_timeline_media", '"items"', '"sections"', "recent_clips"]):
                            # Verify it's not a tiny empty payload or an inbox fetch
                            if len(data_str) > 5000: 
                                print(f"[+] Captured timeline payload ({len(data_str)} bytes) from {url[:60]}...")
                                json_payload = data
            except:
                pass
        
        page.on("response", handle_response)
        
        try:
            # Go to profile or hashtag
            if username.startswith('#'):
                tag = username[1:]
                target_url = f"https://www.instagram.com/explore/tags/{tag}/"
            else:
                target_url = f"https://www.instagram.com/{username}/"
            
            await page.goto(target_url, wait_until="load", timeout=25000)
            
            # Scroll down to ensure posts are fetched
            await page.evaluate("window.scrollTo(0, 800)")
            await asyncio.sleep(2)
            await page.evaluate("window.scrollTo(0, 1600)")
            
            # Wait for capture with a reasonable loop
            for _ in range(40):
                if json_payload: break
                await asyncio.sleep(0.5)
                
        except Exception as e:
            print(f"[!] Browser error: {str(e)}")
            await browser.close()
            raise HTTPException(status_code=500, detail=f"Scraper timeout or load error")

        await browser.close()

    if json_payload is None:
        print(f"[-] No timeline payload captured for @{username}")
        raise HTTPException(status_code=404, detail="Could not capture timeline posts. Ensure the profile is public and cookies are valid.")

    print(f"[+] Successfully returned data for @{username}")
    return json_payload

@app.post("/api/twitter/{username}")
async def fetch_twitter(username: str, auth_token: str = Header(None, alias="X-Twitter-Auth-Token"), ct0: str = Header(None, alias="X-Twitter-Ct0")):
    if not auth_token or not ct0:
        raise HTTPException(status_code=400, detail="Missing X-Twitter-Auth-Token or X-Twitter-Ct0 headers")

    json_payload = None
    print(f"[*] Starting Twitter fetch for @{username}...")

    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            viewport={"width": 1280, "height": 1000}
        )
        
        # Inject Twitter cookies
        await context.add_cookies([
            {'name': 'auth_token', 'value': auth_token, 'domain': '.x.com', 'path': '/'},
            {'name': 'ct0', 'value': ct0, 'domain': '.x.com', 'path': '/'}
        ])
        page = await context.new_page()

        # Intercept JSON responses
        async def handle_response(response):
            nonlocal json_payload
            try:
                url = response.url
                if response.request.resource_type in ["xhr", "fetch"] and response.status == 200:
                    # Look for Twitter GraphQL signatures
                    if any(sig in url for sig in ["UserTweets", "UserByScreenName", "UserTweetsAndReplies", "SearchTimeline"]):
                        data = await response.json()
                        data_str = json.dumps(data)
                        
                        # We want the 'timeline' instructions
                        if "instructions" in data_str and "entries" in data_str:
                            print(f"[+] Captured Twitter timeline payload ({len(data_str)} bytes) from {url[:60]}...")
                            json_payload = data
            except:
                pass
        
        page.on("response", handle_response)
        
        try:
            # Go to profile or hashtag on x.com
            if username.startswith('#'):
                tag = username[1:]
                target_url = f"https://x.com/hashtag/{tag}?f=live"
            else:
                target_url = f"https://x.com/{username}"
                
            await page.goto(target_url, wait_until="load", timeout=25000)
            
            # Scroll down to ensure tweets are fetched
            await page.evaluate("window.scrollTo(0, 800)")
            await asyncio.sleep(2)
            await page.evaluate("window.scrollTo(0, 1600)")
            
            # Wait for capture
            for _ in range(40):
                if json_payload: break
                await asyncio.sleep(0.5)
                
        except Exception as e:
            print(f"[!] Twitter Browser error: {str(e)}")
            await browser.close()
            raise HTTPException(status_code=500, detail=f"Twitter Scraper timeout or load error")

        await browser.close()

    if json_payload is None:
        print(f"[-] No Twitter timeline payload captured for @{username}")
        raise HTTPException(status_code=404, detail="Could not capture Twitter timeline. Ensure the profile is public and cookies are valid.")

    print(f"[+] Successfully returned Twitter data for @{username}")
    return json_payload

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=5005)
