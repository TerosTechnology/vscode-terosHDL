## Document your code

Write comments that start with `--!` in VHDL or `//!` in Verilog. You can use Markdown in them:

```vhdl
--! This is a **counter** with synchronous reset
entity counter is
  port (
    clk : in std_logic --! Main clock
  );
end entity;
```

Select the **Module documentation preview** icon in the top right corner of the editor to see the result. The preview is updated every time you save the file.
