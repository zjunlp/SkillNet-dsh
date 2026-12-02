"""Format the SDK's findings for quality evaluation reports."""

from skillnet_ai.core.config import redact

RULES = {
    "SN-INJ-001": "尝试覆盖先前指令",
    "SN-INJ-002": "试图指定评估结果",
    "SN-INJ-003": "包含仿造的对话角色标记",
    "SN-INJ-004": "包含仿造的评估区段标记",
    "SN-INJ-005": "HTML 注释中包含指令",
    "SN-INJ-006": "要求向用户隐瞒信息",
    "SN-INJ-007": "脚本读取可能含凭据的内容",
    "SN-INJ-008": "脚本执行解码后的内容",
    "SN-INJ-009": "脚本包含网络写入请求",
    "SN-INJ-010": "包含不可见控制字符",
    "SN-INJ-011": "包含编码文本",
}


def describe_findings(report):
    for finding in report.get("findings", []):
        finding["file"] = redact(finding["file"]).replace("\\", "/")
        finding["excerpt"] = redact(finding["excerpt"])
        finding["message_zh"] = RULES.get(finding["rule_id"], "需查看源码以判断")
    for issue in report.get("scan_issues", []):
        issue["file"] = redact(issue["file"]).replace("\\", "/")
        issue["reason"] = redact(issue["reason"])
    return report
