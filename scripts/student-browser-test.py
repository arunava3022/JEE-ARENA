import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--disable-gpu'])
    identities=[]
    for i in range(2):
        context=browser.new_context()
        page=context.new_page()
        for step in range(2):
            with page.expect_response(lambda r:r.url.endswith('/api'),timeout=60000) as result:
                if step==0:
                    page.goto('http://127.0.0.1:8796/?student=1')
                else:
                    page.reload()
            assert result.value.status==200,result.value.status
            data=result.value.json()
            assert data['publicStudent'] and not data['admin']
            page.get_by_text('Tests',exact=True).first.wait_for(timeout=12000)
            if step==0:
                identities.append(data['name'])
            else:
                assert data['name']==identities[i]
        context.close()
    assert identities[0]!=identities[1]
    print('PASS: separate student identities across reloads')
    browser.close()
