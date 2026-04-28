export interface JianyingErrorAnalysis {
  type: string;
  userMessage: string;
  fixSuggestion: string;
  severity: 'error' | 'warning';
}

export function classifyJianyingError(stderr: string): JianyingErrorAnalysis {
  const text = stderr.toLowerCase();

  if (text.includes('modulenotfounderror') || text.includes('importerror')) {
    return {
      type: 'dependency_missing',
      userMessage: 'Python 缺少必要依赖',
      fixSuggestion: '请运行 pip install -r requirements.txt 或手动安装 jy_wrapper 依赖',
      severity: 'error',
    };
  }

  if (text.includes('permissionerror') || text.includes('access is denied') || text.includes('权限')) {
    return {
      type: 'permission_denied',
      userMessage: '无法写入剪映草稿目录',
      fixSuggestion: '请以管理员身份运行应用，或更改导出路径权限',
      severity: 'error',
    };
  }

  if (text.includes('filenotfounderror') || text.includes('找不到文件')) {
    return {
      type: 'file_not_found',
      userMessage: '某个素材文件已移动或删除',
      fixSuggestion: "请在素材面板中点击'重新定位'",
      severity: 'error',
    };
  }

  if (text.includes('jianyingpro') || text.includes('剪映') || (text.includes('draft') && text.includes('not found'))) {
    return {
      type: 'jianying_not_found',
      userMessage: '无法找到剪映专业版或草稿目录',
      fixSuggestion: '请确认剪映已安装，并在设置 → 集成中配置正确路径',
      severity: 'error',
    };
  }

  if (stderr.length > 0 && !text.includes('draft_path')) {
    return {
      type: 'python_runtime',
      userMessage: 'Python 脚本执行出错',
      fixSuggestion: '请查看详细日志，或尝试重新导出',
      severity: 'error',
    };
  }

  return {
    type: 'unknown',
    userMessage: '导出过程中发生未知错误',
    fixSuggestion: '已生成诊断包，请查看日志文件或联系支持',
    severity: 'error',
  };
}

export interface DiagnosticPackageInput {
  script: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  errorAnalysis: JianyingErrorAnalysis;
  compatibilityReport?: string;
  projectSnapshot?: string;
}

export function generateDiagnosticPackage(
  input: DiagnosticPackageInput,
  outputDir: string,
): string {
  const fs = require('fs');
  const path = require('path');

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const pkgDir = path.join(outputDir, `aiedit-jianying-debug-${timestamp}`);

  if (!fs.existsSync(pkgDir)) {
    fs.mkdirSync(pkgDir, { recursive: true });
  }

  fs.writeFileSync(path.join(pkgDir, 'generated_script.py'), input.script, 'utf-8');
  fs.writeFileSync(path.join(pkgDir, 'execution_log.txt'), [
    `Exit Code: ${input.exitCode ?? 'null'}`,
    `--- STDOUT ---`,
    input.stdout || '(empty)',
    `--- STDERR ---`,
    input.stderr || '(empty)',
  ].join('\n'), 'utf-8');

  fs.writeFileSync(path.join(pkgDir, 'error_analysis.txt'), [
    `Error Type: ${input.errorAnalysis.type}`,
    `User Message: ${input.errorAnalysis.userMessage}`,
    `Fix Suggestion: ${input.errorAnalysis.fixSuggestion}`,
    `Severity: ${input.errorAnalysis.severity}`,
  ].join('\n'), 'utf-8');

  if (input.compatibilityReport) {
    fs.writeFileSync(path.join(pkgDir, 'compatibility_report.json'), input.compatibilityReport, 'utf-8');
  }

  if (input.projectSnapshot) {
    fs.writeFileSync(path.join(pkgDir, 'project_snapshot.json'), input.projectSnapshot, 'utf-8');
  }

  return pkgDir;
}
