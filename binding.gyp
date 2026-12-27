{
	'targets': [
		{
			'target_name': 'binding',
			# Without it, the compiler does not report the functions that a later V8 removes
			'defines': [ 'V8_DEPRECATION_WARNINGS=1' ],
			'sources': [ 'src/binding/binding.cc' ]
		}
	]
}
