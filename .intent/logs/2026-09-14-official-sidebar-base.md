# Official sidebar as the current realization base

The selected Harness target `c291e7961a515f6d7af9304e7fd1d257929aef26` now ships an official right-sidebar platform with layout, tabs, resource opening, Files and document preview. Inspection of the composed private profile showed both that official row and the historical `dsh-right-sidebar` row, so replaying the old package unchanged would retain two competing sidebar implementations.

The user decided: “以官方为基底、旧插件降为增强层就行，STATE里的功能只要实现了不在乎是不是以其它为基底的”. The current realization therefore uses the official sidebar as its base and retains this package only for effects required by STATE that the official implementation lacks. This changes implementation ownership, not the promised behavior. It does not establish that those missing effects are implemented or accepted.
