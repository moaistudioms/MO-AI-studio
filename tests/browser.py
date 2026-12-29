from playwright.sync_api import sync_playwright
import sys, os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM'))
 for w in [390,1440,320,412,820,1280]:
  t=b.new_page(viewport=dict(width=w,height=860));t.set_default_timeout(5000)
  errors=[]
  t.on('pageerror',lambda e:errors.append(str(e)))
  t.goto(sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:4010/',wait_until='domcontentloaded')
  t.wait_for_selector('.shortcuts')
  t.add_style_tag(content='*{scroll-behavior:auto!important;transition:none!important;animation:none!important}')
  t.locator('.shortcuts button').first.click()
  t.locator('.mo-chat [role=log] button').first.click()
  assert t.locator('textarea').input_value()
  t.go_back()
  t.wait_for_selector('.shortcuts')
  t.locator('.all-pages').click()
  n=t.locator('.mo-grid section button').count()
  for j in range(n):
   if j:t.locator('.all-pages').click()
   e=t.locator('.mo-grid section button').nth(j);k=e.inner_text();e.click()
   assert t.evaluate('document.documentElement.scrollWidth<=innerWidth'),(w,k)
  t.evaluate("location.hash='auth'")
  t.get_by_text('ورود نمایشی',exact=True).click()
  t.wait_for_selector('.dashboard-shell')
  assert n>=23 and not errors,(n,errors)
  print('ok',w,n)
  t.close()
