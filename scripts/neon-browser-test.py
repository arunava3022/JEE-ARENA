import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--disable-gpu'])
 ctx=b.new_context(http_credentials={'username':'tester','password':os.environ['PASS']})
 page=ctx.new_page()
 page.on('pageerror',lambda e:print(str(e)[:120]))
 for role in ['teacher','student']:
  with page.expect_response(lambda r:r.url.endswith('/api') and r.status==200,timeout=60000) as got:
   page.goto('http://127.0.0.1:8796/?'+role+'=1')
  data=got.value.json()
  assert data['admin']==(role=='teacher')
  page.get_by_text('Tests',exact=True).first.wait_for(timeout=10000)
  print('PASS frontend',role,'list via Worker',flush=True)
 b.close()
