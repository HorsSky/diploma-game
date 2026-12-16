# Добавляет в созданный Capacitor-проект цель UI-тестов (AppUITests) и общую схему AppMonkey. Запускается на macOS после «cap add ios».
require 'xcodeproj'
proj_path = 'ios/App/App.xcodeproj'
proj = Xcodeproj::Project.open(proj_path)
app = proj.targets.find { |t| t.name == 'App' } or abort 'нет цели App'
dep = app.build_configurations.first.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] || '15.0'
ui = proj.new_target(:ui_test_bundle, 'AppUITests', :ios, dep)
grp = proj.main_group.new_group('AppUITests', 'AppUITests')
ref = grp.new_file('MonkeyUITests.swift')
ui.add_file_references([ref])
ui.add_dependency(app)
ui.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['TEST_TARGET_NAME'] = 'App'
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'horsky.d2m.uitests'
  s['GENERATE_INFOPLIST_FILE'] = 'YES'
  s['SWIFT_VERSION'] = '5.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['CODE_SIGNING_ALLOWED'] = 'NO'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['CURRENT_PROJECT_VERSION'] = '1'
  s['MARKETING_VERSION'] = '1.0'
end
proj.save
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app)
scheme.add_test_target(ui)
scheme.set_launch_target(app)
scheme.save_as(proj_path, 'AppMonkey', true)
puts 'AppUITests и схема AppMonkey добавлены'
