set_units -time ns
create_clock -name core -period 4.0 [get_ports core_clk]
set_input_delay 0.3 -clock core [get_ports {din[0]}]
set_output_delay 0.2 -clock core [get_ports data_out]
