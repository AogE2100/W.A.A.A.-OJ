# csitest C++20 出题库

`csitest.hpp` 是 C++20 出题库的统一入口，各功能分别实现在 `include/csitest/`。独立使用时复制整个 `include/` 目录，并把它加入编译器的头文件搜索路径，即可在命令行、其他 OJ 或 CatSilicide 中编写 validator。

```cpp
#include "csitest.hpp"

int main() {
	return csitest::validate([](csitest::input& in) {
		const auto n = in.integer("n", 1, 100);
		in.newline();
		for (int i = 0; i < n; ++i) {
			if (i != 0) in.space();
			in.integer("value", -1000, 1000);
		}
		in.optional_newline();
	});
}
```

`validate` 默认从标准输入读取，回调结束后检查文件结尾。合法输入返回 0。无效数据返回 1，并将位置和原因写到标准错误；列号从 1 开始按字节计算。校验多个字段的关系时可调用 `in.require(condition, message)`。

换行默认只接受 LF。若题目允许 LF 和 CRLF，在回调开头调用 `in.allow_crlf();`。传入自己的文件流时，用 `std::ios::binary` 打开文件以保留原始换行字节。

在本目录中运行以下命令可独立构建和测试。

```sh
cmake -S . -B build
cmake --build build
(cd build && ctest --output-on-failure)
```

12 种内置 checker 共用命令行程序 `csitest-check`。第一个参数为规则名，随后依次传入题目输入、选手输出、标准答案和可选的报告文件。例如，`ncmp` 按顺序比较 64 位整数，`rcmp6` 按 1e-6 的绝对或相对误差比较浮点数序列。

```sh
./build/csitest-check ncmp input.txt output.txt answer.txt report.txt
./build/csitest-check rcmp6 input.txt output.txt answer.txt
```

修改某个规则的比较类型、数量或精度时，见[规则表](include/csitest/builtin_rules.hpp)。逐行、逐项和无序比较的实现见[比较算法](include/csitest/builtin.hpp)。

同目录还提供生成器、答案检查器和交互器接口。参见 [用法、版本和与上游的行为对比](https://github.com/Siornya/W.A.A.A.-OJ/blob/main/docs/testlib-comparison.md)。
