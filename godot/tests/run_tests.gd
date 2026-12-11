extends SceneTree
## Headless test runner: `godot --headless --path godot -s tests/run_tests.gd`.
## Runs every `test_*` method in tests/test_*.gd (optionally filtered by
## `-- --only=<file substring>`), awaiting physics tests, and exits non-zero
## on any failure.

var failures := 0
var passed := 0


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	await process_frame
	var only := ""
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--only="):
			only = arg.get_slice("=", 1)
	var files := DirAccess.get_files_at("res://tests")
	files.sort()
	for file in files:
		if not file.begins_with("test_") or not file.ends_with(".gd"):
			continue
		if not only.is_empty() and not file.contains(only):
			continue
		var script: GDScript = load("res://tests/" + file)
		for method in script.get_script_method_list():
			var name: String = method["name"]
			if not name.begins_with("test_"):
				continue
			var case: TestCase = script.new()
			case.tree = self
			await case.call(name)
			case.cleanup()
			# queue_free() leaves the old cabinet in the physics space until
			# the end of the frame. Never start a fixture on top of it.
			await process_frame
			if case.errors.is_empty():
				passed += 1
				print("  ok   %s.%s" % [file.get_basename(), name])
			else:
				failures += 1
				print("  FAIL %s.%s" % [file.get_basename(), name])
				for e in case.errors:
					print("         " + e)
	print("%d passed, %d failed" % [passed, failures])
	quit(1 if failures > 0 else 0)
