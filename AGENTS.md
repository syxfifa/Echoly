# Echoly 开发流程

- 每次完成一批改动时运行 `node scripts/self-test.mjs`。项目有功能代码后，将对应的内部测试接入此入口，测试失败时以非零状态退出。
- 更新根目录 `VERSION` 后再次自测，将改动和版本号一起暂存。默认递增补丁版本，新增兼容功能时递增次版本，有破坏性变更时递增主版本。
- 提交时由 `.githooks/pre-commit` 对暂存快照重新自测，并检查版本号严格高于上次提交。自测失败时修复后重新验证。
- 新克隆的仓库需运行一次 `git config --local core.hooksPath .githooks` 启用提交钩子。自测需要 Node.js。
